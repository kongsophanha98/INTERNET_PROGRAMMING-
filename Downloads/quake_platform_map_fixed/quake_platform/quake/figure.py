"""Builds the Plotly map: base layer, quake markers, ring highlight, timeline player."""
from datetime import datetime, timezone

import numpy as np
import plotly.graph_objects as go
import streamlit as st

from .config import MAX_FRAMES, REGION_BOUNDS, SOURCE_COLORS


# ---------- marker styling ----------
def point_color(q, color_by, now):
    if color_by == "Source":
        return SOURCE_COLORS.get(q.source, "#94a3b8")
    if color_by == "Magnitude":
        return ("#dc2626" if q.mag >= 7 else "#f97316" if q.mag >= 6
                else "#facc15" if q.mag >= 5 else "#38bdf8")
    if color_by == "Age":
        h = (now - q.time.to_pydatetime()).total_seconds() / 3600
        return ("#f43f5e" if h < 24 else "#fbbf24" if h < 168
                else "#22d3ee" if h < 720 else "#64748b")
    return ("#ef4444" if q.depth < 30 else "#f59e0b" if q.depth < 70
            else "#22d3ee" if q.depth < 300 else "#6366f1")


def make_quake_trace(sub_df, s, C, now):
    rows = list(sub_df.itertuples())
    colors = [point_color(q, s.color_by, now) for q in rows]
    sizes = [max(6, (q.mag - 3) * s.size * 2) for q in rows]
    text_labels = [f"M{q.mag:.1f}" if (s.labels and q.mag >= 6) else "" for q in rows]
    hover = (
        "<b>M" + sub_df["mag"].round(1).astype(str) + "</b> (" + sub_df["region"] + " · " + sub_df["source"] + ")<br>"
        + sub_df["place"] + "<br>"
        + sub_df["time"].dt.strftime("%Y-%m-%d %H:%M UTC") + "<br>"
        + "Depth " + sub_df["depth"].round(1).astype(str) + " km"
    )
    return go.Scattergeo(
        lon=sub_df["lon"],
        lat=sub_df["lat"],
        text=text_labels,
        textposition="middle right",
        textfont=dict(color=C["tx"], size=11),
        hovertext=hover,
        hoverinfo="text",
        mode="markers+text" if s.labels else "markers",
        showlegend=False,
        marker=dict(size=sizes, color=colors, opacity=0.8,
                    line=dict(width=0.7, color=C["marker_line"])),
    )


def make_ring_trace(focus_df, s, C):
    if focus_df.empty:
        return go.Scattergeo(lon=[], lat=[], mode="markers", hoverinfo="skip", showlegend=False)
    ring_sizes = [max(16, (q.mag - 3) * s.size * 2 + 8) for q in focus_df.itertuples()]
    return go.Scattergeo(
        lon=focus_df["lon"],
        lat=focus_df["lat"],
        mode="markers",
        hoverinfo="skip",
        showlegend=False,
        marker=dict(size=ring_sizes, color="rgba(0,0,0,0)",
                    line=dict(width=2.5, color=C["picked"])),
    )


# ---------- timeline frames ----------
def build_frames(df_chrono, s, C, now):
    n_total = len(df_chrono)
    if n_total <= MAX_FRAMES:
        end_indices = list(range(1, n_total + 1))
    else:
        end_indices = sorted(set(np.linspace(1, n_total, MAX_FRAMES, dtype=int).tolist()))

    cumulative = s.play_style.startswith("Cumulative")
    frames, steps, prev_end = [], [], 0

    for idx, end_i in enumerate(end_indices):
        sub = df_chrono.iloc[:end_i] if cumulative else df_chrono.iloc[prev_end:end_i]
        newest = df_chrono.iloc[prev_end:end_i]
        prev_end = end_i

        cur = newest.iloc[-1]
        t_label = cur["time"].strftime("%Y-%m-%d %H:%M UTC")
        if len(newest) == 1:
            caption = f"{t_label}  |  M{cur['mag']:.1f} {cur['region']} ({end_i}/{n_total})"
        else:
            caption = f"{t_label}  |  +{len(newest)} quakes ({end_i}/{n_total})"

        fname = f"frame_{idx}"
        frames.append(go.Frame(
            name=fname, traces=[1, 2],
            data=[make_quake_trace(sub, s, C, now), make_ring_trace(newest, s, C)],
        ))
        steps.append(dict(
            method="animate", label=caption,
            args=[[fname], dict(mode="immediate",
                                frame=dict(duration=s.frame_ms, redraw=True),
                                transition=dict(duration=0))],
        ))
    return frames, steps


# ---------- player controls ----------
def _play_button(label, from_current, ms):
    return dict(label=label, method="animate", args=[None, dict(
        frame=dict(duration=ms, redraw=True), transition=dict(duration=0),
        fromcurrent=from_current, mode="immediate")])


def _updatemenus(frames, s, C):
    ms = s.frame_ms
    return [dict(
        type="buttons", direction="left", x=0.015, y=0.140,
        xanchor="left", yanchor="bottom",
        bgcolor=C["btn"], bordercolor=C["border"], borderwidth=1,
        font=dict(color=C["tx"], size=12), showactive=False,
        buttons=[
            _play_button("▶ Play (Oldest → Newest)", False, ms),
            _play_button("▶ Resume", True, ms),
            dict(label="⏸ Pause", method="animate", args=[[None], dict(
                frame=dict(duration=0, redraw=False), transition=dict(duration=0),
                mode="immediate")]),
            dict(label="⏭ Show All", method="animate", args=[[frames[-1].name], dict(
                frame=dict(duration=0, redraw=True), transition=dict(duration=0),
                mode="immediate")]),
        ],
    )]


def _sliders(steps, C):
    return [dict(
        active=len(steps) - 1, x=0.015, y=0.015, len=0.97,
        xanchor="left", yanchor="bottom",
        bgcolor=C["btn"], activebgcolor=C["tx"],
        bordercolor=C["border"], borderwidth=1, tickcolor=C["muted"],
        font=dict(color=C["muted"], size=10),
        currentvalue=dict(prefix="Timeline: ", visible=True, xanchor="left",
                          font=dict(color=C["tx"], size=13)),
        pad=dict(t=6, b=4), steps=steps,
    )]


# ---------- map view ----------
def _view_ranges(picked, s):
    if picked is not None:
        return [picked.lon - 1.4, picked.lon + 1.4], [picked.lat - 1.1, picked.lat + 1.1]
    if s.region in REGION_BOUNDS:
        return REGION_BOUNDS[s.region]
    return [122.5 - s.sea, 146.0 + s.sea], [24.0 - s.sea, 46.0 + s.sea]


# ---------- public entry point ----------
def build_figure(df_chrono, picked, s, C):
    """df_chrono: filtered quakes oldest->newest. picked: selected table row or None."""
    now = datetime.now(timezone.utc)
    frames, steps = build_frames(df_chrono, s, C, now)

    ring_df = df_chrono[df_chrono["id"] == picked.id] if picked is not None else df_chrono.iloc[0:0]
    fig = go.Figure(
        data=[
            go.Choropleth(
                locations=["JPN"], locationmode="ISO-3", z=[1],
                colorscale=[[0, C["land"]], [1, C["land"]]], showscale=False,
                hoverinfo="skip", marker_line_color=C["line"], marker_line_width=1.2,
            ),
            make_quake_trace(df_chrono, s, C, now),
            make_ring_trace(ring_df, s, C),
        ],
        frames=frames,
    )

    lon_range, lat_range = _view_ranges(picked, s)
    zoom_state = f"{s.region}-{s.sea}-{picked.id if picked is not None else ''}-{s.zoom_rev}"

    # map on top (y 0.22-1.0), player card below
    fig.update_geos(
        domain=dict(x=[0.0, 1.0], y=[0.22, 1.0]),
        lonaxis_range=lon_range, lataxis_range=lat_range,
        projection_type="mercator", resolution=50,
        showland=False, showcountries=False, showcoastlines=False,
        showlakes=True, lakecolor=C["ocean"],
        showocean=True, oceancolor=C["ocean"], bgcolor=C["ocean"],
        showframe=True, framecolor=C["border"], framewidth=1,
        uirevision=zoom_state,
    )
    fig.update_layout(
        height=700,
        margin=dict(l=0, r=0, t=0, b=0),
        paper_bgcolor=C["bg"],
        dragmode="zoom",
        shapes=[dict(type="rect", xref="paper", yref="paper",
                     x0=0.0, y0=0.0, x1=1.0, y1=0.202,
                     fillcolor=C["card"], line=dict(color=C["border"], width=1),
                     layer="below")],
        updatemenus=_updatemenus(frames, s, C),
        sliders=_sliders(steps, C),
    )
    return fig


PLOT_CONFIG = {
    "scrollZoom": True,
    "displayModeBar": True,
    "displaylogo": False,
    "modeBarButtonsToRemove": ["lasso2d", "select2d", "toImage"],
}
