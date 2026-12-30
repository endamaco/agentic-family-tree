"""Agentic Family Tree: a family archive where every fact names its source.

    from agentic_family_tree import Archive
    archive = Archive.open("my-archive")
    archive.search("Vito")
"""
from .archive import Archive
from .build import RuleBroken

__all__ = ["Archive", "RuleBroken"]
__version__ = "1.1.0"
