"""Local launcher so `python run_local.py` works on Windows.
Not needed for deployment: deploy app.py directly."""
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
APP = os.path.join(HERE, "app.py")

cred = os.path.expanduser("~/.streamlit/credentials.toml")
if not os.path.exists(cred):
    os.makedirs(os.path.dirname(cred), exist_ok=True)
    with open(cred, "w") as fh:
        fh.write('[general]\nemail = ""\n')

code = (
    "import asyncio, sys\n"
    "if sys.platform == 'win32':\n"
    "    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())\n"
    "from streamlit.web import cli\n"
    f"sys.argv = ['streamlit', 'run', {APP!r}]\n"
    "cli.main()\n"
)
try:
    subprocess.run([sys.executable, "-c", code], cwd=HERE)
except KeyboardInterrupt:
    pass
