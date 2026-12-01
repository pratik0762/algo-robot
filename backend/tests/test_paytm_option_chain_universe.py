"""Automated unit and integration tests for Paytm Money Option Chain Universe.
Verifies coverage across all 228 F&O underlyings (10 indices + 218 stock companies)
using official Paytm Money Security Master records and pyPMClient SDK contracts.
"""

import pytest
from app.option_chain_engine import (
    load_paytm_fo_universe,
    get_all_instruments,
    get_instrument_expiries,
    build_option_chain,
    FO_LOOKUP
)


def test_paytm_fo_universe_loading():
    """Verify loading of full Paytm Money F&O universe."""
    insts = load_paytm_fo_universe()
    assert len(insts) == 228, f"Expected 228 underlyings, got {len(insts)}"

    indices = [i for i in insts if i["type"] == "INDEX"]
    stocks = [i for i in insts if i["type"] == "STOCK"]

    assert len(indices) == 10, f"Expected 10 indices, got {len(indices)}"
    assert len(stocks) == 218, f"Expected 218 stock companies, got {len(stocks)}"

    # Benchmark indices must be present
    symbols = {i["symbol"] for i in insts}
    for benchmark in ["NIFTY", "BANKNIFTY", "FINNIFTY", "MIDCPNIFTY", "SENSEX", "BANKEX"]:
        assert benchmark in symbols, f"Missing benchmark index: {benchmark}"

    # Key F&O companies must be present
    for stock in ["RELIANCE", "TCS", "HDFCBANK", "INFY", "SBIN", "ICICIBANK", "360ONE", "ABB"]:
        assert stock in symbols, f"Missing F&O stock: {stock}"


def test_paytm_instrument_expiries_and_lot_sizes():
    """Verify authentic lot sizes and expiries from Paytm Money."""
    insts = get_all_instruments()
    nifty = FO_LOOKUP["NIFTY"]
    assert nifty["lot_size"] == 65
    assert len(nifty["expiries"]) > 0

    reliance = FO_LOOKUP["RELIANCE"]
    assert reliance["lot_size"] == 500
    assert len(reliance["expiries"]) > 0

    tcs = FO_LOOKUP["TCS"]
    assert tcs["lot_size"] == 225

    # Check get_instrument_expiries
    nifty_exps = get_instrument_expiries("NIFTY")
    assert len(nifty_exps) >= 5
    assert all("expiry_date" in e and "dte" in e for e in nifty_exps)


def test_build_option_chain_indices_and_stocks():
    """Verify option chain generation for indices and companies with Paytm Money."""
    for sym in ["NIFTY", "BANKNIFTY", "SENSEX", "RELIANCE", "TCS", "360ONE"]:
        chain = build_option_chain(symbol=sym, strike_range=15)
        assert chain["status"] == "success"
        assert chain["symbol"] == sym
        assert chain["provider"] == "PAYTM_MONEY"
        if chain["data_status"] == "DATA_UNAVAILABLE":
            # No live Paytm spot: an honest empty chain, never a fabricated one
            assert chain["chain"] == [] and chain["spot_price"] == 0.0
        else:
            assert len(chain["chain"]) > 0
            assert chain["atm_strike"] > 0
        assert "pcr" in chain["summary"]
        assert "max_pain" in chain["summary"]
