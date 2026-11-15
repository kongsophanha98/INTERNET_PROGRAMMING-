"""Constants and dropdown options (no logic here)."""

OFF = "Offshore / other"

REGION_BOUNDS = {
    "Hokkaido": ([139.0, 146.5], [41.0, 46.0]),
    "Tohoku": ([138.8, 143.0], [36.7, 42.0]),
    "Kanto": ([138.0, 142.0], [34.2, 37.5]),
    "Chubu": ([135.5, 140.2], [34.2, 38.8]),
    "Kansai": ([134.2, 137.5], [33.0, 36.2]),
    "Chugoku": ([130.5, 134.8], [33.5, 36.2]),
    "Shikoku": ([131.8, 135.2], [32.4, 34.6]),
    "Kyushu": ([129.0, 132.6], [30.5, 34.4]),
    "Okinawa": ([123.5, 130.5], [24.0, 28.5]),
    "Ogasawara": ([139.5, 143.5], [24.0, 28.5]),
}
REGION_GROUPS = {
    "Eastern Japan": ("Hokkaido", "Tohoku", "Kanto", "Chubu"),
    "Western Japan": ("Kansai", "Chugoku", "Shikoku", "Kyushu", "Okinawa"),
}
REGIONS = [
    "All of Japan", "Eastern Japan", "Western Japan", "Hokkaido", "Tohoku", "Kanto",
    "Chubu", "Kansai", "Chugoku", "Shikoku", "Kyushu", "Okinawa", "Ogasawara", OFF,
]

DEPTHS = {
    "Any depth": (0, 1000),
    "Shallow (under 30 km)": (0, 30),
    "Medium (30-70 km)": (30, 70),
    "Deep (70-300 km)": (70, 300),
    "Very deep (over 300 km)": (300, 1000),
}
PERIODS = {
    "Last 24 hours": 1,
    "Last 7 days": 7,
    "Last 30 days": 30,
    "Last 90 days": 90,
    "Last 12 months": "12m",
}
SPEEDS = {
    "Slow (1.0s / step)": 1000,
    "Normal (0.4s / step)": 400,
    "Fast (0.15s / step)": 150,
    "Turbo (0.05s / step)": 50,
}
SOURCES = ["All sources", "USGS", "JMA", "EMSC", "Archive"]
SOURCE_COLORS = {"USGS": "#38bdf8", "JMA": "#34d399", "EMSC": "#fb923c", "Archive": "#c084fc"}

MAX_FRAMES = 120
TABLE_ROWS = 300
