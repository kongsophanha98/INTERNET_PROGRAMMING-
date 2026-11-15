"""Sidebar widgets. render_sidebar() returns one Settings object."""
from dataclasses import dataclass

import streamlit as st
from streamlit_autorefresh import st_autorefresh

from .config import DEPTHS, PERIODS, REGIONS, SOURCES, SPEEDS


@dataclass
class Settings:
    period: str
    min_mag: float
    include_archive: bool
    auto: bool
    region: str
    depth: str
    source: str
    search: str
    play_style: str
    frame_ms: int
    color_by: str
    size: int
    labels: bool
    light: bool
    sea: float
    zoom_rev: int


def render_sidebar() -> Settings:
    if "zoom_rev" not in st.session_state:
        st.session_state.zoom_rev = 0

    st.sidebar.title("Settings")
    with st.sidebar.expander("Data", expanded=True):
        period = st.selectbox("Time period", list(PERIODS), index=2)
        min_mag = st.selectbox("Minimum magnitude", [2.5, 3.5, 4.0, 4.5, 5.0, 6.0], index=2)
        include_archive = st.toggle("Include research archive quakes (1897–2026)", value=True)
        auto = st.toggle("Refresh every 5 minutes", value=True)
        if st.button("Reload data", use_container_width=True):
            st.cache_data.clear()
    with st.sidebar.expander("Filters", expanded=True):
        region = st.selectbox("Region", REGIONS)
        depth = st.selectbox("Depth", list(DEPTHS))
        source = st.selectbox("Source", SOURCES)
        search = st.text_input("Search place")
    with st.sidebar.expander("Timeline Player", expanded=True):
        play_style = st.selectbox("Playback style", ["Cumulative (build up)", "Single step (event by event)"])
        speed_label = st.selectbox("Playback speed", list(SPEEDS), index=1)
    with st.sidebar.expander("Display", expanded=True):
        color_by = st.selectbox("Colour circles by", ["Depth", "Magnitude", "Age", "Source"])
        size = st.slider("Circle size", 2, 8, 4)
        labels = st.toggle("Label magnitude 6 and above", value=True)
        light = st.toggle("Light interface")
    with st.sidebar.expander("Map", expanded=True):
        sea = st.slider("Sea shown around Japan (degrees)", 0.5, 5.0, 1.5, 0.5)
        if st.button("Reset zoom to Japan", use_container_width=True):
            st.session_state.zoom_rev += 1
    if auto:
        st_autorefresh(interval=300000, key="auto")

    return Settings(
        period=period, min_mag=min_mag, include_archive=include_archive, auto=auto,
        region=region, depth=depth, source=source, search=search,
        play_style=play_style, frame_ms=SPEEDS[speed_label],
        color_by=color_by, size=size, labels=labels, light=light, sea=sea,
        zoom_rev=st.session_state.zoom_rev,
    )
