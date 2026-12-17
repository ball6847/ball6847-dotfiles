from shiftplan.schedule import Shift, describe_shift


def test_describe_shift():
    assert describe_shift(Shift("E00001", "09:05", "17:00"), 545) == "E00001 from 09:05"
