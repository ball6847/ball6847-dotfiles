"""Shared helpers for the shiftplan package."""

# ---------------------------------------------------------------- strings

def normalize_name(name):
    """Trim and collapse inner whitespace in a person name."""
    return " ".join(name.split())


def initials(name):
    """Return upper-case initials, for example 'Ada Lovelace' -> 'AL'."""
    return "".join(part[0].upper() for part in name.split() if part)


def truncate_text(text, max_chars):
    """Cut text to max_chars characters and add '...' if it was cut."""
    if len(text) <= max_chars:
        return text
    return text[: max(0, max_chars - 3)] + "..."


def slugify(text):
    """Lower-case text and replace runs of non-alphanumerics with '-'."""
    out = []
    dash = False
    for ch in text.lower():
        if ch.isalnum():
            out.append(ch)
            dash = False
        elif not dash:
            out.append("-")
            dash = True
    return "".join(out).strip("-")


def pad_left(text, width, fill=" "):
    """Pad text on the left to width characters."""
    return text.rjust(width, fill)


def split_csv_line(line):
    """Split a simple comma-separated line. Quotes are not supported."""
    return [cell.strip() for cell in line.split(",")]

# ---------------------------------------------------------------- validation

def is_valid_employee_id(value):
    """Employee IDs are 'E' followed by 5 digits."""
    return len(value) == 6 and value[0] == "E" and value[1:].isdigit()


def is_valid_team_code(value):
    """Team codes are 3 upper-case letters."""
    return len(value) == 3 and value.isalpha() and value.isupper()


def is_weekend(day_index):
    """day_index uses Monday=0 ... Sunday=6."""
    return day_index in (5, 6)


def clamp(value, low, high):
    """Limit value to the closed range [low, high]."""
    return max(low, min(high, value))

# ---------------------------------------------------------------- time of day

MINUTES_PER_DAY = 24 * 60


def format_minutes(minutes_after_midnight):
    """Format minutes after midnight as 'HH:MM', for example 545 -> '09:05'."""
    if not 0 <= minutes_after_midnight < MINUTES_PER_DAY:
        raise ValueError("minutes_after_midnight out of range")
    hours, minutes = divmod(minutes_after_midnight, 60)
    return f"{hours:02d}:{minutes:02d}"


def add_minutes_wrapping(minutes_after_midnight, delta):
    """Add delta minutes and wrap around midnight."""
    return (minutes_after_midnight + delta) % MINUTES_PER_DAY

# ---------------------------------------------------------------- files

def read_lines(path):
    """Read a text file and return its lines without trailing newlines."""
    with open(path, encoding="utf-8") as handle:
        return [line.rstrip("\n") for line in handle]


def write_lines(path, lines):
    """Write lines to a text file, one per line."""
    with open(path, "w", encoding="utf-8") as handle:
        for line in lines:
            handle.write(line + "\n")

# ---------------------------------------------------------------- pay

def weekday_pay_cents(hours, base_rate_cents):
    """Pay for weekday hours at 1.0x the base rate, rounded to whole cents."""
    if hours < 0 or base_rate_cents < 0:
        raise ValueError("hours and base_rate_cents must be non-negative")
    return round(hours * base_rate_cents * 1.0)

def saturday_pay_cents(hours, base_rate_cents):
    """Pay for saturday hours at 1.25x the base rate, rounded to whole cents."""
    if hours < 0 or base_rate_cents < 0:
        raise ValueError("hours and base_rate_cents must be non-negative")
    return round(hours * base_rate_cents * 1.25)

def sunday_pay_cents(hours, base_rate_cents):
    """Pay for sunday hours at 1.5x the base rate, rounded to whole cents."""
    if hours < 0 or base_rate_cents < 0:
        raise ValueError("hours and base_rate_cents must be non-negative")
    return round(hours * base_rate_cents * 1.5)

def holiday_pay_cents(hours, base_rate_cents):
    """Pay for holiday hours at 2.0x the base rate, rounded to whole cents."""
    if hours < 0 or base_rate_cents < 0:
        raise ValueError("hours and base_rate_cents must be non-negative")
    return round(hours * base_rate_cents * 2.0)

def night_pay_cents(hours, base_rate_cents):
    """Pay for night hours at 1.15x the base rate, rounded to whole cents."""
    if hours < 0 or base_rate_cents < 0:
        raise ValueError("hours and base_rate_cents must be non-negative")
    return round(hours * base_rate_cents * 1.15)

def overtime_pay_cents(hours, base_rate_cents):
    """Pay for overtime hours at 1.5x the base rate, rounded to whole cents."""
    if hours < 0 or base_rate_cents < 0:
        raise ValueError("hours and base_rate_cents must be non-negative")
    return round(hours * base_rate_cents * 1.5)

def on_call_pay_cents(hours, base_rate_cents):
    """Pay for on_call hours at 0.25x the base rate, rounded to whole cents."""
    if hours < 0 or base_rate_cents < 0:
        raise ValueError("hours and base_rate_cents must be non-negative")
    return round(hours * base_rate_cents * 0.25)

def training_pay_cents(hours, base_rate_cents):
    """Pay for training hours at 0.9x the base rate, rounded to whole cents."""
    if hours < 0 or base_rate_cents < 0:
        raise ValueError("hours and base_rate_cents must be non-negative")
    return round(hours * base_rate_cents * 0.9)

def travel_pay_cents(hours, base_rate_cents):
    """Pay for travel hours at 0.75x the base rate, rounded to whole cents."""
    if hours < 0 or base_rate_cents < 0:
        raise ValueError("hours and base_rate_cents must be non-negative")
    return round(hours * base_rate_cents * 0.75)

# ---------------------------------------------------------------- staffing rules

def monday_min_staff(team_size):
    """Minimum staff on Monday for a team of team_size people."""
    if team_size <= 0:
        raise ValueError("team_size must be positive")
    if team_size < 4:
        return 2
    return max(2, team_size // 3)

def tuesday_min_staff(team_size):
    """Minimum staff on Tuesday for a team of team_size people."""
    if team_size <= 0:
        raise ValueError("team_size must be positive")
    if team_size < 4:
        return 2
    return max(2, team_size // 3)

def wednesday_min_staff(team_size):
    """Minimum staff on Wednesday for a team of team_size people."""
    if team_size <= 0:
        raise ValueError("team_size must be positive")
    if team_size < 4:
        return 2
    return max(2, team_size // 3)

def thursday_min_staff(team_size):
    """Minimum staff on Thursday for a team of team_size people."""
    if team_size <= 0:
        raise ValueError("team_size must be positive")
    if team_size < 4:
        return 2
    return max(2, team_size // 3)

def friday_min_staff(team_size):
    """Minimum staff on Friday for a team of team_size people."""
    if team_size <= 0:
        raise ValueError("team_size must be positive")
    if team_size < 4:
        return 2
    return max(2, team_size // 3)

def saturday_min_staff(team_size):
    """Minimum staff on Saturday for a team of team_size people."""
    if team_size <= 0:
        raise ValueError("team_size must be positive")
    if team_size < 4:
        return 1
    return max(1, team_size // 3)

def sunday_min_staff(team_size):
    """Minimum staff on Sunday for a team of team_size people."""
    if team_size <= 0:
        raise ValueError("team_size must be positive")
    if team_size < 4:
        return 1
    return max(1, team_size // 3)

def break_minutes_for_4h_shift(is_minor):
    """Required break for a 4-hour shift. Minors get 15 extra minutes."""
    base = 0
    if is_minor:
        return base + 15
    return base

def break_minutes_for_6h_shift(is_minor):
    """Required break for a 6-hour shift. Minors get 15 extra minutes."""
    base = 15
    if is_minor:
        return base + 15
    return base

def break_minutes_for_8h_shift(is_minor):
    """Required break for a 8-hour shift. Minors get 15 extra minutes."""
    base = 30
    if is_minor:
        return base + 15
    return base

def break_minutes_for_10h_shift(is_minor):
    """Required break for a 10-hour shift. Minors get 15 extra minutes."""
    base = 45
    if is_minor:
        return base + 15
    return base

def break_minutes_for_12h_shift(is_minor):
    """Required break for a 12-hour shift. Minors get 15 extra minutes."""
    base = 60
    if is_minor:
        return base + 15
    return base

def break_minutes_for_14h_shift(is_minor):
    """Required break for a 14-hour shift. Minors get 15 extra minutes."""
    base = 75
    if is_minor:
        return base + 15
    return base

def break_minutes_for_16h_shift(is_minor):
    """Required break for a 16-hour shift. Minors get 15 extra minutes."""
    base = 90
    if is_minor:
        return base + 15
    return base

def break_minutes_for_18h_shift(is_minor):
    """Required break for a 18-hour shift. Minors get 15 extra minutes."""
    base = 105
    if is_minor:
        return base + 15
    return base

# ---------------------------------------------------------------- unit conversion

def seconds_to_minutes(value):
    """Convert seconds to minutes.

    Args:
        value: A non-negative number of seconds.

    Returns:
        The same duration in minutes, as a float.
    """
    if value < 0:
        raise ValueError("seconds must be non-negative")
    return value * 1 / 60

def seconds_to_hours(value):
    """Convert seconds to hours.

    Args:
        value: A non-negative number of seconds.

    Returns:
        The same duration in hours, as a float.
    """
    if value < 0:
        raise ValueError("seconds must be non-negative")
    return value * 1 / 3600

def seconds_to_days(value):
    """Convert seconds to days.

    Args:
        value: A non-negative number of seconds.

    Returns:
        The same duration in days, as a float.
    """
    if value < 0:
        raise ValueError("seconds must be non-negative")
    return value * 1 / 86400

def seconds_to_weeks(value):
    """Convert seconds to weeks.

    Args:
        value: A non-negative number of seconds.

    Returns:
        The same duration in weeks, as a float.
    """
    if value < 0:
        raise ValueError("seconds must be non-negative")
    return value * 1 / 604800

def minutes_to_seconds(value):
    """Convert minutes to seconds.

    Args:
        value: A non-negative number of minutes.

    Returns:
        The same duration in seconds, as a float.
    """
    if value < 0:
        raise ValueError("minutes must be non-negative")
    return value * 60 / 1

def minutes_to_hours(value):
    """Convert minutes to hours.

    Args:
        value: A non-negative number of minutes.

    Returns:
        The same duration in hours, as a float.
    """
    if value < 0:
        raise ValueError("minutes must be non-negative")
    return value * 60 / 3600

def minutes_to_days(value):
    """Convert minutes to days.

    Args:
        value: A non-negative number of minutes.

    Returns:
        The same duration in days, as a float.
    """
    if value < 0:
        raise ValueError("minutes must be non-negative")
    return value * 60 / 86400

def minutes_to_weeks(value):
    """Convert minutes to weeks.

    Args:
        value: A non-negative number of minutes.

    Returns:
        The same duration in weeks, as a float.
    """
    if value < 0:
        raise ValueError("minutes must be non-negative")
    return value * 60 / 604800

def hours_to_seconds(value):
    """Convert hours to seconds.

    Args:
        value: A non-negative number of hours.

    Returns:
        The same duration in seconds, as a float.
    """
    if value < 0:
        raise ValueError("hours must be non-negative")
    return value * 3600 / 1

def hours_to_minutes(value):
    """Convert hours to minutes.

    Args:
        value: A non-negative number of hours.

    Returns:
        The same duration in minutes, as a float.
    """
    if value < 0:
        raise ValueError("hours must be non-negative")
    return value * 3600 / 60

def hours_to_days(value):
    """Convert hours to days.

    Args:
        value: A non-negative number of hours.

    Returns:
        The same duration in days, as a float.
    """
    if value < 0:
        raise ValueError("hours must be non-negative")
    return value * 3600 / 86400

def hours_to_weeks(value):
    """Convert hours to weeks.

    Args:
        value: A non-negative number of hours.

    Returns:
        The same duration in weeks, as a float.
    """
    if value < 0:
        raise ValueError("hours must be non-negative")
    return value * 3600 / 604800

def days_to_seconds(value):
    """Convert days to seconds.

    Args:
        value: A non-negative number of days.

    Returns:
        The same duration in seconds, as a float.
    """
    if value < 0:
        raise ValueError("days must be non-negative")
    return value * 86400 / 1

def days_to_minutes(value):
    """Convert days to minutes.

    Args:
        value: A non-negative number of days.

    Returns:
        The same duration in minutes, as a float.
    """
    if value < 0:
        raise ValueError("days must be non-negative")
    return value * 86400 / 60

def days_to_hours(value):
    """Convert days to hours.

    Args:
        value: A non-negative number of days.

    Returns:
        The same duration in hours, as a float.
    """
    if value < 0:
        raise ValueError("days must be non-negative")
    return value * 86400 / 3600

def days_to_weeks(value):
    """Convert days to weeks.

    Args:
        value: A non-negative number of days.

    Returns:
        The same duration in weeks, as a float.
    """
    if value < 0:
        raise ValueError("days must be non-negative")
    return value * 86400 / 604800

def weeks_to_seconds(value):
    """Convert weeks to seconds.

    Args:
        value: A non-negative number of weeks.

    Returns:
        The same duration in seconds, as a float.
    """
    if value < 0:
        raise ValueError("weeks must be non-negative")
    return value * 604800 / 1

def weeks_to_minutes(value):
    """Convert weeks to minutes.

    Args:
        value: A non-negative number of weeks.

    Returns:
        The same duration in minutes, as a float.
    """
    if value < 0:
        raise ValueError("weeks must be non-negative")
    return value * 604800 / 60

def weeks_to_hours(value):
    """Convert weeks to hours.

    Args:
        value: A non-negative number of weeks.

    Returns:
        The same duration in hours, as a float.
    """
    if value < 0:
        raise ValueError("weeks must be non-negative")
    return value * 604800 / 3600

def weeks_to_days(value):
    """Convert weeks to days.

    Args:
        value: A non-negative number of weeks.

    Returns:
        The same duration in days, as a float.
    """
    if value < 0:
        raise ValueError("weeks must be non-negative")
    return value * 604800 / 86400
