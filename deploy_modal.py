"""Static hosting of web/ (ripple page, recorded run, 3D plant tour) on Modal, as a backup to the Vercel link.

    modal deploy deploy_modal.py      -> prints the public URL
Read-only: serves the files in web/ and nothing else. No database, no agent, no keys.
"""
from pathlib import Path
import modal

WEB = Path(__file__).resolve().parent / "web"
image = modal.Image.debian_slim().pip_install("fastapi[standard]").add_local_dir(WEB, "/web", ignore=[".vercel", ".vercel/**", ".gitignore"])
app = modal.App("knockon-web", image=image)


@app.function()
@modal.asgi_app()
def web():
    from fastapi import FastAPI
    from fastapi.staticfiles import StaticFiles
    api = FastAPI()
    api.mount("/", StaticFiles(directory="/web", html=True), name="web")
    return api
