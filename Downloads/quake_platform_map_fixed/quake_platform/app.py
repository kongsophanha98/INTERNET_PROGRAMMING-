"""Entry point:  streamlit run app.py   (or: python run_local.py)"""
import pandas as pd
import streamlit as st

st.set_page_config(page_title="Japan Earthquake Explorer", layout="wide")

from quake.config import PERIODS
from quake.data import apply_filters, load
from quake.figure import PLOT_CONFIG, build_figure
from quake.sidebar import render_sidebar
from quake.theme import get_palette, inject_css
from quake.views import render_metrics, render_table, selected_row

s = render_sidebar()
C = get_palette(s.light)
inject_css(C)

st.title("Japan Earthquake Explorer")

try:
    period = PERIODS[s.period]
    if period == "12m":
        now = pd.Timestamp.now(tz="UTC")
        period = (now - (now - pd.DateOffset(months=12))).total_seconds() / 86400
    df = load(period, s.min_mag, s.include_archive)
except Exception as err:
    st.error(f"Could not load earthquake data: {err}")
    st.stop()

df = apply_filters(df, s)
if df.empty:
    st.warning("No earthquakes match these settings. Try a longer period or lower magnitude.")
    st.stop()

# newest first for the table, oldest first for the timeline player
df = df.sort_values("time", ascending=False).reset_index(drop=True)
df_chrono = df.sort_values("time", ascending=True).reset_index(drop=True)

picked = selected_row(df)
fig = build_figure(df_chrono, picked, s, C)
st.plotly_chart(fig, use_container_width=True, config=PLOT_CONFIG)

render_metrics(df)
render_table(df)
