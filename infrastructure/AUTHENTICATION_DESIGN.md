# AeroGuard v2 Authentication Design (Production)

**Member 3 (Deon) — Architecture Document**

## Overview

This document describes the **production-ready authentication design** for the AeroGuard v2 Flutter mobile application using **Amazon Cognito User Pools** with JWT-based API authorization.

**Current Status:** Development environment has NO authentication (open API). This design is for future production deployment and does NOT modify the current contract or create AWS resources.

---

## Why Cognito?

✅ **No shared secrets in mobile app** — Each user has their own JWT token
✅ **Standard OAuth 2.0 / OIDC** — Industry-standard authentication flow
✅ **Free Tier:** 50,000 MAUs (monthly active users) free — well above hackathon scale
✅ **Managed service** — No password storage, no token management infrastructure
✅ **Mobile SDK support** — AWS Amplify Flutter library handles token refresh automatically

---

## Architecture

```
┌─────────────────┐
│  Flutter App    │
│                 │
│  1. User signs  │
│     up / logs   │
│     in via      │
│     Cognito     │
│     Hosted UI   │
│                 │
│  2. Receives    │
│     ID token &  │
│     access      │
│     token       │
└────────┬────────┘
         │
         │ 3. API requests include
         │    Authorization: Bearer <id_token>
         │
         ▼
┌─────────────────────────────────────┐
│  API Gateway HTTP API               │
│                                     │
│  ┌───────────────────────────────┐ │
│  │ JWT Authorizer (Cognito)      │ │
│  │                               │ │
│  │ 1. Validates JWT signature    │ │
│  │ 2. Checks expiration          │ │
│  │ 3. Verifies issuer & audience │ │
│  │ 4. Extracts `sub` (user ID)   │ │
│  └───────────────┬───────────────┘ │
│                  │                 │
│                  │ 4. Passes       │
│                  │    sub as       │
│                  │    X-Owner-Id   │
│                  ▼                 │
│  ┌───────────────────────────────┐ │
│  │ Lambda Handler                │ │
│  │ (put_room, get_plan, etc.)    │ │
│  │                               │ │
│  │ Uses X-Owner-Id for DynamoDB  │ │
│  │ row-level access control      │ │
│  └───────────────────────────────┘ │
└─────────────────────────────────────┘
```

---

## CDK Changes for Production

### 1. Create Cognito User Pool

```typescript
// In lib/constructs/auth.ts (new file)

import * as cognito from 'aws-cdk-lib/aws-cognito';

export class AuthConstruct extends Construct {
  public readonly userPool: cognito.UserPool;
  public readonly userPoolClient: cognito.UserPoolClient;

  constructor(scope: Construct, id: string) {
    super(scope, id);

    // --- User Pool ---
    this.userPool = new cognito.UserPool(this, 'UserPool', {
      userPoolName: 'aeroguard-users',
      selfSignUpEnabled: true,
      signInAliases: { email: true },
      autoVerify: { email: true },
      passwordPolicy: {
        minLength: 8,
        requireLowercase: true,
        requireUppercase: true,
        requireDigits: true,
        requireSymbols: false,
      },
      accountRecovery: cognito.AccountRecovery.EMAIL_ONLY,
      removalPolicy: cdk.RemovalPolicy.DESTROY, // Dev environment
    });

    // --- App Client (Flutter app) ---
    this.userPoolClient = new cognito.UserPoolClient(this, 'UserPoolClient', {
      userPoolClientName: 'aeroguard-flutter',
      userPool: this.userPool,
      authFlows: {
        userPassword: true, // Username/password auth
        userSrp: true,      // Secure Remote Password
      },
      generateSecret: false, // Mobile apps don't use client secrets
      preventUserExistenceErrors: true,
    });
  }
}
```

### 2. Add JWT Authorizer to API Gateway

```typescript
// In lib/constructs/api.ts

import * as cognito from 'aws-cdk-lib/aws-cognito';
import * as apigwv2_authorizers from 'aws-cdk-lib/aws-apigatewayv2-authorizers';

export interface ApiConstructProps {
  // ... existing props
  userPool: cognito.UserPool;      // Add this
  userPoolClient: cognito.UserPoolClient; // Add this
}

export class ApiConstruct extends Construct {
  constructor(scope: Construct, id: string, props: ApiConstructProps) {
    super(scope, id);

    // --- JWT Authorizer ---
    const authorizer = new apigwv2_authorizers.HttpJwtAuthorizer(
      'CognitoAuthorizer',
      `https://cognito-idp.ap-south-1.amazonaws.com/${props.userPool.userPoolId}`,
      {
        jwtAudience: [props.userPoolClient.userPoolClientId],
        identitySource: ['$request.header.Authorization'],
      },
    );

    // --- HTTP API (with authorizer) ---
    this.httpApi = new apigwv2.HttpApi(this, 'HttpApi', {
      apiName: 'aeroguard-v2-api',
      description: 'AeroGuard v2 — Member 3 (Deon) HTTP API (Cognito JWT auth)',
      defaultAuthorizer: authorizer, // Apply to all routes
      corsPreflight: {
        allowOrigins: ['*'], // Production: restrict to mobile app origin
        allowMethods: [
          apigwv2.CorsHttpMethod.GET,
          apigwv2.CorsHttpMethod.POST,
          apigwv2.CorsHttpMethod.PUT,
          apigwv2.CorsHttpMethod.OPTIONS,
        ],
        allowHeaders: ['Content-Type', 'Authorization'],
        maxAge: cdk.Duration.days(1),
      },
    });

    // Routes inherit the default authorizer...
  }
}
```

### 3. Extract `sub` Claim in Lambda Handlers

API Gateway automatically passes JWT claims in the `requestContext.authorizer.jwt.claims` object. The Lambda handler extracts the `sub` claim (Cognito user ID) and uses it as the `owner_id`.

```python
# In infrastructure/backend/handlers/put_room.py

def handler(event: dict, context: Any = None) -> dict:
    # Extract owner_id from Cognito JWT (passed by API Gateway authorizer)
    jwt_claims = event.get("requestContext", {}).get("authorizer", {}).get("jwt", {}).get("claims", {})
    owner_id = jwt_claims.get("sub")  # Cognito user ID (UUID)

    if not owner_id:
        return {
            "statusCode": 401,
            "body": json.dumps({"error": "Unauthorized: missing or invalid JWT"}),
        }

    # Rest of handler uses owner_id for DynamoDB row-level access control
    room_id = event.get("pathParameters", {}).get("id")
    body = json.loads(event.get("body", "{}"))

    # ... existing put_room logic
```

---

## Flutter App Changes

### 1. Add Amplify Auth Dependency

```yaml
# pubspec.yaml

dependencies:
  flutter:
    sdk: flutter
  amplify_flutter: ^2.0.0
  amplify_auth_cognito: ^2.0.0
```

### 2. Configure Amplify

```dart
// lib/amplifyconfiguration.dart

const amplifyconfig = '''
{
  "UserAgent": "aws-amplify-cli/2.0",
  "Version": "1.0",
  "auth": {
    "plugins": {
      "awsCognitoAuthPlugin": {
        "UserAgent": "aws-amplify/cli",
        "Version": "0.1.0",
        "IdentityManager": {
          "Default": {}
        },
        "CredentialsProvider": {
          "CognitoIdentity": {
            "Default": {
              "PoolId": "ap-south-1:xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx",
              "Region": "ap-south-1"
            }
          }
        },
        "CognitoUserPool": {
          "Default": {
            "PoolId": "ap-south-1_xxxxxxxxx",
            "AppClientId": "xxxxxxxxxxxxxxxxxxxxxxxxxx",
            "Region": "ap-south-1"
          }
        },
        "Auth": {
          "Default": {
            "authenticationFlowType": "USER_SRP_AUTH"
          }
        }
      }
    }
  }
}
''';
```

### 3. Initialize Amplify in main.dart

```dart
// lib/main.dart

import 'package:amplify_flutter/amplify_flutter.dart';
import 'package:amplify_auth_cognito/amplify_auth_cognito.dart';
import 'amplifyconfiguration.dart';

Future<void> _configureAmplify() async {
  try {
    await Amplify.addPlugin(AmplifyAuthCognito());
    await Amplify.configure(amplifyconfig);
    safePrint('Amplify configured successfully');
  } catch (e) {
    safePrint('Error configuring Amplify: $e');
  }
}

void main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await _configureAmplify();
  runApp(const MyApp());
}
```

### 4. Sign-In UI

```dart
// lib/screens/sign_in_screen.dart

import 'package:amplify_flutter/amplify_flutter.dart';

class SignInScreen extends StatefulWidget {
  @override
  _SignInScreenState createState() => _SignInScreenState();
}

class _SignInScreenState extends State<SignInScreen> {
  final _emailController = TextEditingController();
  final _passwordController = TextEditingController();

  Future<void> _signIn() async {
    try {
      final result = await Amplify.Auth.signIn(
        username: _emailController.text.trim(),
        password: _passwordController.text,
      );

      if (result.isSignedIn) {
        // Navigate to home screen
        Navigator.pushReplacementNamed(context, '/home');
      }
    } on AuthException catch (e) {
      // Show error dialog
      showDialog(
        context: context,
        builder: (context) => AlertDialog(
          title: const Text('Sign In Failed'),
          content: Text(e.message),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context),
              child: const Text('OK'),
            ),
          ],
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Sign In')),
      body: Padding(
        padding: const EdgeInsets.all(16.0),
        child: Column(
          children: [
            TextField(
              controller: _emailController,
              decoration: const InputDecoration(labelText: 'Email'),
              keyboardType: TextInputType.emailAddress,
            ),
            TextField(
              controller: _passwordController,
              decoration: const InputDecoration(labelText: 'Password'),
              obscureText: true,
            ),
            const SizedBox(height: 20),
            ElevatedButton(
              onPressed: _signIn,
              child: const Text('Sign In'),
            ),
          ],
        ),
      ),
    );
  }
}
```

### 5. Add ID Token to API Requests

```dart
// lib/services/api_service.dart

import 'package:amplify_flutter/amplify_flutter.dart';
import 'package:http/http.dart' as http;

class ApiService {
  static const baseUrl = 'https://xxxxxxxxxx.execute-api.ap-south-1.amazonaws.com';

  Future<String> _getIdToken() async {
    final session = await Amplify.Auth.fetchAuthSession() as CognitoAuthSession;
    return session.userPoolTokensResult.value.idToken.raw;
  }

  Future<http.Response> putRoom(String roomId, Map<String, dynamic> roomData) async {
    final idToken = await _getIdToken();

    final response = await http.put(
      Uri.parse('$baseUrl/rooms/$roomId'),
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer $idToken', // JWT token
      },
      body: jsonEncode(roomData),
    );

    return response;
  }

  Future<http.Response> getPlan(String roomId) async {
    final idToken = await _getIdToken();

    final response = await http.get(
      Uri.parse('$baseUrl/rooms/$roomId/plan'),
      headers: {
        'Authorization': 'Bearer $idToken',
      },
    );

    return response;
  }

  // ... other API methods
}
```

---

## Security Benefits

1. **No shared API keys** — Each user has a unique JWT token
2. **Row-level access control** — DynamoDB queries filtered by `owner_id = sub`
3. **Token expiration** — ID tokens expire after 1 hour (configurable)
4. **Automatic token refresh** — Amplify SDK handles refresh tokens
5. **Revocable sessions** — Admin can disable/delete users in Cognito
6. **MFA support** — Can enable SMS or TOTP MFA for additional security

---

## Cost Estimate (Production)

**Cognito Free Tier:** 50,000 MAUs (monthly active users) free

For the hackathon:
- 20 rooms = ~10–20 users (some users may have multiple rooms)
- **Cost: $0** (well within free tier)

Post-hackathon (100 users):
- **Cost: $0** (still within free tier)

**Pricing beyond free tier:** $0.0055 per MAU (after 50,000)

---

## Migration Path (Dev → Production)

1. **Deploy Cognito User Pool** (CDK changes above)
2. **Update API Gateway** to require JWT authorizer
3. **Update Lambda handlers** to extract `sub` from JWT claims
4. **Update Flutter app** to use Amplify Auth
5. **Migrate existing test users** to Cognito (if any)
6. **Remove X-Owner-Id header** (now derived from JWT `sub`)

---

## Development Environment (Current)

**Current Status:** NO authentication, CORS allows all origins

**X-Owner-Id header:** Currently passed directly by the mobile app (dev convenience)

**Risk:** Any client can impersonate any user by changing X-Owner-Id

**Acceptable for:** Hackathon demo / local testing

**NOT acceptable for:** Production deployment

---

**END OF DOCUMENT**
