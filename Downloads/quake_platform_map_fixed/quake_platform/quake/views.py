"""Bottom-of-page widgets: metrics, table (with row selection), CSV download."""
import streamlit as st

from .config import TABLE_ROWS


def selected_row(df):
    """Row picked in the table on the previous run (df must be the same sorted df the table uses)."""
    sel = st.session_state.get("tbl", {}).get("selection", {}).get("rows", [])
    return df.iloc[sel[0]] if sel and sel[0] < len(df) else None


def render_metrics(df):
    c1, c2, c3, c4 = st.columns(4)
    c1.metric("Unique Earthquakes", len(df))
    c2.metric("Strongest", f"M {df.mag.max():.1f}")
    c3.metric("Average depth", f"{df.depth.mean():.0f} km")
    c4.metric("Magnitude 5+", int((df.mag >= 5).sum()))


def render_table(df):
    table = df[["time", "mag", "depth", "region", "source", "place"]].head(TABLE_ROWS).copy()
    table["time"] = table.time.dt.strftime("%Y-%m-%d %H:%M")
    st.caption("Click a row to zoom the map to that earthquake, or use scroll / drag-box on the map to zoom in.")
    st.dataframe(
        table,
        use_container_width=True,
        hide_index=True,
        key="tbl",
        on_select="rerun",
        selection_mode="single-row",
    )
    st.download_button(
        "Download shown quakes (CSV)",
        df.to_csv(index=False),
        "japan_earthquakes_shown.csv",
        "text/csv",
    )
