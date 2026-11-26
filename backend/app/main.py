from fastapi import FastAPI

from app import models  # noqa: F401  (registers tables on Base.metadata)
from app.database import Base, engine
from app.routers import auth, cases, children, devices, doctors, password, ws
from app.services import inference_service


def create_app() -> FastAPI:
    Base.metadata.create_all(bind=engine)
    inference_service.load()

    app = FastAPI(title="FluoroTwin API")
    app.include_router(auth.router)
    app.include_router(password.router)
    app.include_router(children.router)
    app.include_router(doctors.router)
    app.include_router(cases.router)
    app.include_router(devices.router)
    app.include_router(ws.router)
    return app


app = create_app()
