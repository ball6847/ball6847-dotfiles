"""Shift records and simple schedule queries."""

from dataclasses import dataclass

from shiftplan.utils import format_minutes


@dataclass
class Shift:
    employee_id: str
    start: str  # "HH:MM"
    end: str  # "HH:MM", may be earlier than start for overnight shifts


def describe_shift(shift, start_minutes):
    """Return a one-line description such as 'E00001 from 09:05'."""
    return f"{shift.employee_id} from {format_minutes(start_minutes)}"


def shift_length_minutes(shift):
    """Return the length of the shift in minutes."""
    raise NotImplementedError
