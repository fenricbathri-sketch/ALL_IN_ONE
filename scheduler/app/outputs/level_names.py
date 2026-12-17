"""
How a level is written in files and messages for people (basics.level_display): "Level 3", or the level's name in an academy that shows
names. Display only: "Level 3" stays the key in every plan. The web app has the same in web/shared/levels.ts.
"""
from typing import Any, Dict

_NAMES: Dict[str, str] = {}


def set_from(cm: Dict[str, Any]) -> None:
    """Called whenever the academy's configuration is applied (clevermate_config.apply_clevermate_profile)."""
    _NAMES.clear()
    if (cm.get("basics") or {}).get("level_display") == "name":
        _NAMES.update({f"Level {x['number']}": x["name"] for x in cm.get("levels") or [] if x.get("name")})


def shown(level: Any) -> Any:
    return _NAMES.get(level, level)
