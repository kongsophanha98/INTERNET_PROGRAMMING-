"""Light/dark palettes and the CSS injected into the page."""
import streamlit as st

LIGHT = dict(
    bg="#f4f6fa", side="#ffffff", card="#ffffff", btn="#f1f5f9", hover="#e2e8f0",
    border="#cbd5e1", tx="#0f172a", muted="#475569", land="#efe9db", line="#64748b",
    ocean="#d8e8f6", marker_line="#1e293b", picked="#0f172a",
)
DARK = dict(
    bg="#070b14", side="#0d1424", card="#111a2e", btn="#0d1424", hover="#1e293b",
    border="#23304a", tx="#f1f5f9", muted="#94a3b8", land="#1e293b", line="#475569",
    ocean="#09111e", marker_line="#09111e", picked="#ffffff",
)


def get_palette(light: bool) -> dict:
    return LIGHT if light else DARK


def inject_css(C: dict) -> None:
    css = f"""<style>
.stApp, [data-testid="stAppViewContainer"] {{ background: {C["bg"]}; color: {C["tx"]}; }}
[data-testid="stHeader"] {{ background: {C["bg"]} !important; border-bottom: 1px solid {C["border"]}; }}
[data-testid="stHeader"] button, [data-testid="stHeader"] svg {{ color: {C["tx"]} !important; fill: {C["tx"]} !important; }}
[data-testid="stSidebar"] {{ background: {C["side"]}; border-right: 1px solid {C["border"]}; }}

.stApp h1, .stApp h2, .stApp h3, .stApp p, .stApp label, .stApp span,
[data-testid="stSidebar"] label, [data-testid="stSidebar"] span, [data-testid="stSidebar"] p,
[data-testid="stMetricValue"], [data-testid="stMetricLabel"] {{ color: {C["tx"]} !important; }}
.stApp [data-testid="stCaptionContainer"] p {{ color: {C["muted"]} !important; }}

[data-testid="stExpander"] {{
    background: {C["card"]};
    border: 1px solid {C["border"]} !important;
    border-radius: 10px;
}}
[data-testid="stExpander"] summary, [data-testid="stExpander"] summary span, [data-testid="stExpander"] summary svg {{
    color: {C["tx"]} !important;
    fill: {C["tx"]} !important;
}}

div[data-baseweb="select"] > div,
div[data-baseweb="input"] > div,
input {{
    background: {C["card"]} !important;
    color: {C["tx"]} !important;
    border-color: {C["border"]} !important;
}}
div[data-baseweb="select"] svg {{ fill: {C["tx"]} !important; }}
div[data-baseweb="popover"], ul[role="listbox"] {{
    background: {C["card"]} !important;
    border: 1px solid {C["border"]} !important;
}}
li[role="option"] {{
    background: {C["card"]} !important;
    color: {C["tx"]} !important;
}}
li[role="option"]:hover, li[role="option"][aria-selected="true"] {{
    background: {C["hover"]} !important;
    color: {C["tx"]} !important;
}}

.stButton > button, .stDownloadButton > button {{
    background: {C["card"]} !important;
    color: {C["tx"]} !important;
    border: 1px solid {C["border"]} !important;
    border-radius: 8px;
}}
.stButton > button:hover, .stDownloadButton > button:hover {{
    background: {C["hover"]} !important;
    border-color: {C["tx"]} !important;
}}

[data-testid="stMetric"] {{
    background: {C["card"]};
    border: 1px solid {C["border"]};
    border-radius: 10px;
    padding: 12px 16px;
}}
[data-testid="stDataFrame"] {{
    border: 1px solid {C["border"]};
    border-radius: 10px;
    overflow: hidden;
}}
</style>"""
    st.markdown(css, unsafe_allow_html=True)
