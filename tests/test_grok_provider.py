"""Tests for Grok (xAI) provider adapter.

Member 3 (Deon) — AI integration tests for Grok provider.
"""

from __future__ import annotations

import os
from unittest.mock import Mock, patch

import pytest

try:
    import requests  # noqa: F401
    HAS_REQUESTS = True
except ImportError:
    HAS_REQUESTS = False

from aeroguard.chat.providers import (
    GrokProvider,
    ProviderUnavailable,
    resolve_provider,
)

pytestmark = pytest.mark.skipif(not HAS_REQUESTS, reason="requests library not installed")


class TestGrokProvider:
    """Test Grok provider initialization and configuration."""

    def test_initialization_requires_api_key(self):
        """GrokProvider must reject empty API keys."""
        with pytest.raises(ValueError, match="api_key is required"):
            GrokProvider("")

        with pytest.raises(ValueError, match="api_key is required"):
            GrokProvider("   ")

    def test_initialization_with_defaults(self):
        """GrokProvider should use sensible defaults."""
        provider = GrokProvider("test-key")
        assert provider.name == "xai_grok"
        assert provider.api_key == "test-key"
        assert provider.model == "grok-beta"
        assert provider.base_url == "https://api.x.ai/v1"
        assert provider.max_tokens == 450
        assert provider.temperature == 0.2
        assert provider.timeout == 30

    def test_initialization_with_custom_config(self):
        """GrokProvider should accept custom configuration."""
        provider = GrokProvider(
            "custom-key",
            model="grok-2",
            base_url="https://custom.api.com/v2/",  # Trailing slash
            max_tokens=1000,
            temperature=0.7,
            timeout=60,
        )
        assert provider.api_key == "custom-key"
        assert provider.model == "grok-2"
        assert provider.base_url == "https://custom.api.com/v2"  # Stripped
        assert provider.max_tokens == 1000
        assert provider.temperature == 0.7
        assert provider.timeout == 60

    @patch("requests.post")
    def test_successful_generation(self, mock_post):
        """GrokProvider should correctly call Grok API and parse response."""
        mock_response = Mock()
        mock_response.status_code = 200
        mock_response.json.return_value = {
            "choices": [{"message": {"content": "This is a test response from Grok."}}]
        }
        mock_post.return_value = mock_response

        provider = GrokProvider("test-key")
        result = provider.generate(
            system="You are a helpful assistant.",
            context_json='{"room": "bedroom", "co2": 450}',
            history=[],
            question="What is the CO2 level?",
        )

        assert result == "This is a test response from Grok."
        mock_post.assert_called_once()
        call_args = mock_post.call_args
        assert call_args[0][0] == "https://api.x.ai/v1/chat/completions"
        assert call_args[1]["headers"]["Authorization"] == "Bearer test-key"
        assert call_args[1]["json"]["model"] == "grok-beta"
        assert call_args[1]["timeout"] == 30

    @patch("requests.post")
    def test_generation_with_history(self, mock_post):
        """GrokProvider should include conversation history in API call."""
        mock_response = Mock()
        mock_response.status_code = 200
        mock_response.json.return_value = {
            "choices": [{"message": {"content": "History preserved."}}]
        }
        mock_post.return_value = mock_response

        provider = GrokProvider("test-key")
        history = [
            {"role": "user", "content": "Previous question"},
            {"role": "assistant", "content": "Previous answer"},
        ]
        result = provider.generate(
            system="System prompt",
            context_json="{}",
            history=history,
            question="Current question",
        )

        assert result == "History preserved."
        call_args = mock_post.call_args
        messages = call_args[1]["json"]["messages"]
        assert len(messages) >= 3  # system + history + current
        assert messages[0]["role"] == "system"
        assert any(m["role"] == "user" and "Previous question" in m["content"] for m in messages)

    @patch("requests.post")
    def test_timeout_raises_provider_unavailable(self, mock_post):
        """GrokProvider should handle timeout errors gracefully."""
        import requests

        mock_post.side_effect = requests.exceptions.Timeout("Request timed out")

        provider = GrokProvider("test-key")
        with pytest.raises(ProviderUnavailable, match="timed out"):
            provider.generate(
                system="System",
                context_json="{}",
                history=[],
                question="Question",
            )

    @patch("requests.post")
    def test_http_error_raises_provider_unavailable(self, mock_post):
        """GrokProvider should handle HTTP errors (401, 429, 500, etc.)."""
        import requests

        mock_response = Mock()
        mock_response.status_code = 429
        mock_response.raise_for_status.side_effect = requests.exceptions.HTTPError(response=mock_response)
        mock_post.return_value = mock_response

        provider = GrokProvider("test-key")
        with pytest.raises(ProviderUnavailable, match="HTTP error: 429"):
            provider.generate(
                system="System",
                context_json="{}",
                history=[],
                question="Question",
            )

    @patch("requests.post")
    def test_connection_error_raises_provider_unavailable(self, mock_post):
        """GrokProvider should handle connection errors."""
        import requests

        mock_post.side_effect = requests.exceptions.ConnectionError("Network unreachable")

        provider = GrokProvider("test-key")
        with pytest.raises(ProviderUnavailable, match="request failed"):
            provider.generate(
                system="System",
                context_json="{}",
                history=[],
                question="Question",
            )

    @patch("requests.post")
    def test_empty_response_raises_provider_unavailable(self, mock_post):
        """GrokProvider should reject empty responses."""
        mock_response = Mock()
        mock_response.status_code = 200
        mock_response.json.return_value = {
            "choices": [{"message": {"content": ""}}]
        }
        mock_post.return_value = mock_response

        provider = GrokProvider("test-key")
        with pytest.raises(ProviderUnavailable, match="empty answer"):
            provider.generate(
                system="System",
                context_json="{}",
                history=[],
                question="Question",
            )

    @patch("requests.post")
    def test_malformed_json_raises_provider_unavailable(self, mock_post):
        """GrokProvider should handle invalid JSON responses."""
        mock_response = Mock()
        mock_response.status_code = 200
        mock_response.json.return_value = {"invalid": "structure"}  # Missing choices
        mock_post.return_value = mock_response

        provider = GrokProvider("test-key")
        with pytest.raises(ProviderUnavailable, match="invalid JSON"):
            provider.generate(
                system="System",
                context_json="{}",
                history=[],
                question="Question",
            )

    @patch("sys.modules", {"requests": None})
    def test_missing_requests_library(self):
        """GrokProvider should fail gracefully if requests is not installed."""
        provider = GrokProvider("test-key")
        with pytest.raises(ProviderUnavailable, match="requests library is not installed"):
            provider.generate(
                system="System",
                context_json="{}",
                history=[],
                question="Question",
            )


class TestResolveProviderWithGrok:
    """Test provider resolution with Grok configuration."""

    def test_grok_via_direct_api_key(self, monkeypatch):
        """resolve_provider should return GrokProvider when AEROGUARD_GROK_API_KEY is set."""
        monkeypatch.setenv("AEROGUARD_GROK_API_KEY", "test-grok-key")
        monkeypatch.delenv("AEROGUARD_BEDROCK_MODEL_ID", raising=False)

        provider = resolve_provider()
        assert isinstance(provider, GrokProvider)
        assert provider.api_key == "test-grok-key"
        assert provider.model == "grok-beta"

    def test_grok_with_custom_model(self, monkeypatch):
        """resolve_provider should use custom Grok model from env."""
        monkeypatch.setenv("AEROGUARD_GROK_API_KEY", "test-key")
        monkeypatch.setenv("AEROGUARD_GROK_MODEL", "grok-2-mini")
        monkeypatch.delenv("AEROGUARD_BEDROCK_MODEL_ID", raising=False)

        provider = resolve_provider()
        assert isinstance(provider, GrokProvider)
        assert provider.model == "grok-2-mini"

    def test_grok_via_secrets_manager(self, monkeypatch):
        """resolve_provider should retrieve Grok key from Secrets Manager."""
        monkeypatch.setenv("AEROGUARD_GROK_API_KEY_SECRET", "arn:aws:secretsmanager:...:secret/grok-key")
        monkeypatch.delenv("AEROGUARD_GROK_API_KEY", raising=False)
        monkeypatch.delenv("AEROGUARD_BEDROCK_MODEL_ID", raising=False)

        with patch("aeroguard.chat.providers._get_secret_from_aws", return_value="secret-grok-key"):
            provider = resolve_provider()
            assert isinstance(provider, GrokProvider)
            assert provider.api_key == "secret-grok-key"

    def test_grok_secrets_failure_falls_back_to_bedrock(self, monkeypatch):
        """If Grok secret retrieval fails, should try Bedrock next."""
        monkeypatch.setenv("AEROGUARD_GROK_API_KEY_SECRET", "arn:aws:secretsmanager:...:invalid")
        monkeypatch.setenv("AEROGUARD_BEDROCK_MODEL_ID", "anthropic.claude-v2")
        monkeypatch.delenv("AEROGUARD_GROK_API_KEY", raising=False)

        with patch("aeroguard.chat.providers._get_secret_from_aws", side_effect=ProviderUnavailable("Secret not found")):
            provider = resolve_provider()
            # Should fall back to Bedrock
            from aeroguard.chat.providers import BedrockProvider
            assert isinstance(provider, BedrockProvider)
            assert provider.model_id == "anthropic.claude-v2"

    def test_grok_takes_priority_over_bedrock(self, monkeypatch):
        """Grok should be selected even if Bedrock is also configured."""
        monkeypatch.setenv("AEROGUARD_GROK_API_KEY", "grok-key")
        monkeypatch.setenv("AEROGUARD_BEDROCK_MODEL_ID", "anthropic.claude-v2")

        provider = resolve_provider()
        assert isinstance(provider, GrokProvider)
        assert provider.api_key == "grok-key"

    def test_disable_llm_ignores_grok(self, monkeypatch):
        """AEROGUARD_DISABLE_LLM should force grounded responder even with Grok configured."""
        monkeypatch.setenv("AEROGUARD_DISABLE_LLM", "true")
        monkeypatch.setenv("AEROGUARD_GROK_API_KEY", "grok-key")

        provider = resolve_provider()
        assert provider is None

    def test_no_provider_configured_returns_none(self, monkeypatch):
        """resolve_provider should return None when no provider is configured."""
        monkeypatch.delenv("AEROGUARD_GROK_API_KEY", raising=False)
        monkeypatch.delenv("AEROGUARD_GROK_API_KEY_SECRET", raising=False)
        monkeypatch.delenv("AEROGUARD_BEDROCK_MODEL_ID", raising=False)
        monkeypatch.delenv("AEROGUARD_DISABLE_LLM", raising=False)

        provider = resolve_provider()
        assert provider is None


class TestGetSecretFromAWS:
    """Test AWS Secrets Manager integration."""

    @patch("boto3.client")
    def test_get_secret_string(self, mock_client_constructor):
        """_get_secret_from_aws should retrieve and return secret string."""
        mock_client = Mock()
        mock_client.get_secret_value.return_value = {"SecretString": "my-api-key"}
        mock_client_constructor.return_value = mock_client

        from aeroguard.chat.providers import _get_secret_from_aws

        result = _get_secret_from_aws("test-secret")
        assert result == "my-api-key"
        mock_client.get_secret_value.assert_called_once_with(SecretId="test-secret")

    @patch("boto3.client")
    def test_get_secret_json_with_api_key(self, mock_client_constructor):
        """_get_secret_from_aws should extract api_key from JSON."""
        mock_client = Mock()
        mock_client.get_secret_value.return_value = {
            "SecretString": '{"api_key": "extracted-key", "other": "data"}'
        }
        mock_client_constructor.return_value = mock_client

        from aeroguard.chat.providers import _get_secret_from_aws

        result = _get_secret_from_aws("test-secret")
        assert result == "extracted-key"

    @patch("boto3.client")
    def test_get_secret_failure_raises_provider_unavailable(self, mock_client_constructor):
        """_get_secret_from_aws should raise ProviderUnavailable on AWS errors."""
        mock_client = Mock()
        mock_client.get_secret_value.side_effect = Exception("AccessDenied")
        mock_client_constructor.return_value = mock_client

        from aeroguard.chat.providers import _get_secret_from_aws

        with pytest.raises(ProviderUnavailable, match="Failed to retrieve secret"):
            _get_secret_from_aws("test-secret")
