"""Provato: a family archive where every fact names its source.

    from provato import Archive
    archive = Archive.open("my-archive")
    archive.search("Vito")
"""
from .archive import Archive
from .build import RuleBroken

__all__ = ["Archive", "RuleBroken"]
__version__ = "0.1.0"
