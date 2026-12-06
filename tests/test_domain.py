import pandas as pd
import pytest

from dynasty import domain


@pytest.mark.parametrize(("current", "redshirting", "expected"), [
    ("FR", False, "SO"),
    ("SO", False, "JR"),
    ("JR", False, "SR"),
    ("SR", False, None),
    ("FR", True, "RS FR"),
    ("RS FR", False, "RS SO"),
    ("RS JR", False, "RS SR"),
    ("RS SR", False, None),
    ("RS SO", True, "RS JR"),   # can't redshirt twice; just advances
])
def test_next_class_year(current, redshirting, expected):
    assert domain.next_class_year(current, redshirting) == expected


def test_passer_rating_scalar():
    # (8.4*250 + 330*2 + 100*20 - 200*1) / 30 = 152.0
    assert domain.passer_rating(20, 30, 250, 2, 1) == 152.0
    assert domain.passer_rating(0, 0, 0, 0, 0) is None


def test_passer_rating_series_handles_zero_attempts():
    out = domain.passer_rating(pd.Series([20, 0]), pd.Series([30, 0]), pd.Series([250, 0]),
                               pd.Series([2, 0]), pd.Series([1, 0]))
    assert out.iloc[0] == 152.0
    assert pd.isna(out.iloc[1])


@pytest.mark.parametrize(("text", "seconds"), [("31:24", 1884), ("0:05", 5), ("", None), (None, None)])
def test_parse_mmss(text, seconds):
    assert domain.parse_mmss(text) == seconds


@pytest.mark.parametrize("bad", ["31", "31:75", "ab:cd"])
def test_parse_mmss_rejects_garbage(bad):
    with pytest.raises(ValueError):
        domain.parse_mmss(bad)


def test_format_mmss_roundtrip():
    assert domain.format_mmss(domain.parse_mmss("28:09")) == "28:09"


@pytest.mark.parametrize(("rank", "bucket"), [(1, "1-25"), (25, "1-25"), (26, "26-50"), (100, "51-100"),
                                              (130, "101+"), (None, "Unknown")])
def test_rank_bucket(rank, bucket):
    assert domain.rank_bucket(rank) == bucket
