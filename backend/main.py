from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from .config import CORS_ORIGINS, ENABLE_DOCS, FRONTEND_DIR
from .db import fetch_one
from .routers import auth, catalog, customer, manager, staff

app = FastAPI(
    title="MealLink API",
    description="Your Meals, Your Budget, Your Way. — FastAPI + MariaDB/MySQL backend",
    version="1.0.0",
    docs_url="/docs" if ENABLE_DOCS else None,
    redoc_url="/redoc" if ENABLE_DOCS else None,
    openapi_url="/openapi.json" if ENABLE_DOCS else None,
)


@app.middleware("http")
async def security_headers_middleware(request: Request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault("Permissions-Policy", "geolocation=(), microphone=(), camera=()")
    return response


app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=(CORS_ORIGINS != ["*"]),
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(catalog.router)
app.include_router(customer.router)
app.include_router(manager.router)
app.include_router(staff.router)


@app.get("/api/live", tags=["System"])
def liveness_check():
    return {"status": "ok"}


@app.get("/api/health", tags=["System"])
def health_check():
    try:
        row = fetch_one(
            "SELECT COUNT(*) AS tables_ok, DATABASE() AS db_name FROM information_schema.tables WHERE table_schema = DATABASE()"
        )
        return {"status": "ok", "database": row}
    except Exception as exc:
        return JSONResponse(
            status_code=503,
            content={"status": "db_error", "detail": type(exc).__name__},
        )


# Serve static frontend assets (CSS, JS, food photography)
app.mount("/css", StaticFiles(directory=str(FRONTEND_DIR / "css")), name="css")
app.mount("/js", StaticFiles(directory=str(FRONTEND_DIR / "js")), name="js")
app.mount("/assets", StaticFiles(directory=str(FRONTEND_DIR / "assets")), name="assets")


@app.get("/", include_in_schema=False)
def serve_index():
    return FileResponse(str(FRONTEND_DIR / "index.html"))


@app.get("/auth.html", include_in_schema=False)
def serve_auth():
    return FileResponse(str(FRONTEND_DIR / "auth.html"))


@app.get("/customer.html", include_in_schema=False)
def serve_customer():
    return FileResponse(str(FRONTEND_DIR / "customer.html"))


@app.get("/manager.html", include_in_schema=False)
def serve_manager():
    return FileResponse(str(FRONTEND_DIR / "manager.html"))


@app.get("/staff.html", include_in_schema=False)
def serve_staff():
    return FileResponse(str(FRONTEND_DIR / "staff.html"))
