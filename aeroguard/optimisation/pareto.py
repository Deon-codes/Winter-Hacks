"""Pareto dominance and non-dominated sorting (minimisation objectives).

Candidate A dominates candidate B when A is no worse than B in every objective
and strictly better in at least one objective. All objectives here are
minimisation objectives (lower is better).

Non-dominated sorting uses a chunked pairwise dominance matrix (O(n^2) memory
in boolean form, O(n^2 d) time). For the sizes used by the planner (a few
thousand points) this is fast and exact. Very large sets fall back to iterative
layer extraction to bound memory.
"""

from __future__ import annotations

import numpy as np

_TOL = 1e-12
_MATRIX_LIMIT = 8000


def dominates(a, b, tol: float = _TOL) -> bool:
    """True if objective vector ``a`` Pareto-dominates ``b`` (minimisation)."""
    a_arr = np.asarray(a, dtype=float)
    b_arr = np.asarray(b, dtype=float)
    if a_arr.shape != b_arr.shape:
        raise ValueError("objective vectors must have the same shape")
    return bool(np.all(a_arr <= b_arr + tol) and np.any(a_arr < b_arr - tol))


def _dominance_matrix(points: np.ndarray, chunk: int = 256) -> np.ndarray:
    """Boolean matrix where ``dom[i, j]`` is True iff i dominates j."""
    n = points.shape[0]
    dom = np.zeros((n, n), dtype=bool)
    for start in range(0, n, chunk):
        stop = min(n, start + chunk)
        block = points[start:stop]
        le = np.all(block[:, None, :] <= points[None, :, :] + _TOL, axis=2)
        lt = np.any(block[:, None, :] < points[None, :, :] - _TOL, axis=2)
        dom[start:stop] = le & lt
    return dom


def _dominated_mask(points: np.ndarray) -> np.ndarray:
    """Boolean array where element i is True if some j dominates i."""
    n = points.shape[0]
    dominated = np.zeros(n, dtype=bool)
    chunk = 256
    for start in range(0, n, chunk):
        stop = min(n, start + chunk)
        block = points[start:stop]
        le = np.all(points[None, :, :] <= block[:, None, :] + _TOL, axis=2)
        lt = np.any(points[None, :, :] < block[:, None, :] - _TOL, axis=2)
        dominated[start:stop] = np.any(le & lt, axis=1)
    return dominated


def pareto_front_indices(objectives: np.ndarray) -> list[int]:
    """Return indices of non-dominated rows of an (n, d) minimisation matrix."""
    points = np.asarray(objectives, dtype=float)
    if points.ndim != 2 or points.shape[0] == 0:
        raise ValueError("objectives must be a non-empty 2-D array")
    if np.any(~np.isfinite(points)):
        raise ValueError("objectives must be finite")
    n = points.shape[0]
    if n > _MATRIX_LIMIT:
        return [int(i) for i in np.flatnonzero(~_dominated_mask(points))]
    dom = _dominance_matrix(points)
    counts = dom.sum(axis=0)
    return [int(i) for i in np.flatnonzero(counts == 0)]


def nondominated_sort(objectives: np.ndarray) -> list[list[int]]:
    """Non-dominated sorting: returns lists of original indices per front."""
    points = np.asarray(objectives, dtype=float)
    if points.ndim != 2 or points.shape[0] == 0:
        raise ValueError("objectives must be a non-empty 2-D array")
    if np.any(~np.isfinite(points)):
        raise ValueError("objectives must be finite")
    n = points.shape[0]
    if n > _MATRIX_LIMIT:
        return _nondominated_sort_large(points)

    dom = _dominance_matrix(points)
    counts = dom.sum(axis=0).astype(np.int32)
    fronts: list[list[int]] = []
    remaining = np.ones(n, dtype=bool)
    while np.any(remaining):
        layer = np.flatnonzero(remaining & (counts == 0))
        if layer.size == 0:
            # Safety net for finite sets: should never happen.
            layer = np.flatnonzero(remaining)
        fronts.append([int(i) for i in layer])
        remaining[layer] = False
        if np.any(remaining):
            dominated_by_layer = dom[layer].sum(axis=0)
            counts = counts - dominated_by_layer.astype(np.int32)
    return fronts


def _nondominated_sort_large(points: np.ndarray) -> list[list[int]]:
    remaining = np.arange(points.shape[0])
    fronts: list[list[int]] = []
    while remaining.size > 0:
        sub = points[remaining]
        dominated = _dominated_mask(sub)
        front_local = np.flatnonzero(~dominated)
        if front_local.size == 0:
            front_local = np.arange(remaining.size)
        fronts.append([int(remaining[i]) for i in front_local])
        remaining = np.delete(remaining, front_local)
    return fronts


def is_on_front(objectives: np.ndarray, index: int) -> bool:
    """Check whether row ``index`` is on the Pareto front of ``objectives``."""
    return index in pareto_front_indices(objectives)
