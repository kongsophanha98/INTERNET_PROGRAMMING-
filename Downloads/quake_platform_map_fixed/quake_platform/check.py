import backend.db as db
from sqlalchemy import text

with db.engine.connect() as conn:
    count = conn.execute(text("SELECT count(*) FROM public.earthquakes")).scalar()
    cols = conn.execute(
        text("SELECT column_name, data_type FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'earthquakes' ORDER BY ordinal_position")
    ).fetchall()
    print("Rows:", count)
    print("Columns:", cols)
