"""Tests for Pareto dominance and non-dominated sorting."""

from __future__ import annotations

import numpy as np
import pytest

from aeroguard.optimisation.pareto import (
    dominates,
    is_on_front,
    nondominated_sort,
    pareto_front_indices,
)


def test_dominates_standard_cases():
    assert dominates([1, 2, 3], [2, 3, 4]) is True
    assert dominates([1, 2, 3], [1, 2, 4]) is True
    assert dominates([1, 2, 3], [1, 2, 3]) is False
    assert dominates([1, 2, 3], [1, 1, 4]) is False
    assert dominates([2, 2, 2], [1, 3, 2]) is False
    assert dominates([1, 1, 1], [1, 1, 1]) is False


def test_dominance_is_asymmetric():
    a = [1.0, 4.0, 2.0]
    b = [2.0, 3.0, 3.0]
    assert not (dominates(a, b) and dominates(b, a))


def test_pareto_front_simple_example():
    points = np.array(
        [
            [1.0, 5.0, 3.0],  # non-dominated
            [2.0, 3.0, 4.0],  # dominated by [1,5,3]? no: 1<=2, 5>3 -> not dominated
            [3.0, 1.0, 2.0],  # non-dominated
            [4.0, 4.0, 5.0],  # dominated
            [1.0, 5.0, 3.0],  # duplicate of first -> non-dominated
        ]
    )
    front = pareto_front_indices(points)
    assert 3 not in front
    assert set(front) == {0, 1, 2, 4}
    assert is_on_front(points, 1) is True
    assert is_on_front(points, 3) is False


def test_every_front_member_is_non_dominated_and_covers_all_points():
    rng = np.random.default_rng(7)
    points = rng.normal(size=(60, 3))
    fronts = nondominated_sort(points)
    flattened = [i for layer in fronts for i in layer]
    assert sorted(flattened) == list(range(60))
    front_set = set(fronts[0])
    assert front_set == set(pareto_front_indices(points))


def test_first_front_dominates_later_fronts():
    rng = np.random.default_rng(11)
    points = rng.uniform(0, 10, size=(40, 3))
    fronts = nondominated_sort(points)
    assert len(fronts) >= 2
    first = points[fronts[0]]
    second = points[fronts[1]]
    for b in second:
        # Every second-front point must be dominated by at least one first-front point.
        assert any(dominates(a, b) for a in first)


def test_two_objective_front_is_sorted_tradeoff():
    points = np.array([[1, 5], [2, 4], [3, 3], [4, 2], [5, 1], [3, 4]])
    front = pareto_front_indices(points)
    assert sorted(front) == [0, 1, 2, 3, 4]


def test_front_with_single_point_and_negative_values():
    assert pareto_front_indices(np.array([[1.0, -2.0, 3.0]])) == [0]
    assert pareto_front_indices(np.array([[-1.0, -2.0], [-2.0, -1.0]])) == [0, 1]


def test_invalid_inputs_raise():
    with pytest.raises(ValueError):
        pareto_front_indices(np.array([]))
    with pytest.raises(ValueError):
        pareto_front_indices(np.array([[1.0, np.nan]]))
    with pytest.raises(ValueError):
        nondominated_sort(np.array([1.0, 2.0]))
