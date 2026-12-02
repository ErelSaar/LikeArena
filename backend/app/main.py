"""
LikeArena FastAPI application.
"""
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .api.routes.simulate import router as simulate_router
from .api.routes.validate import router as validate_router
from .api.routes.fit import router as fit_router
from .api.routes.expression import router as expression_router

app = FastAPI(
    title='LikeArena Simulation API',
    description='Discrete-event simulation backend for LikeArena',
    version='1.0.0',
)

# CORS for local development (Vite dev server on port 5173)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        'http://localhost:5173',
        'http://127.0.0.1:5173',
        'https://likearena.vercel.app',
    ],
    allow_origin_regex=r'https://.*\.vercel\.app',
    allow_credentials=True,
    allow_methods=['*'],
    allow_headers=['*'],
)

app.include_router(simulate_router, prefix='/api')
app.include_router(validate_router, prefix='/api')
app.include_router(fit_router, prefix='/api')
app.include_router(expression_router, prefix='/api')


@app.get('/api/health')
async def health():
    return {'status': 'ok', 'service': 'LikeArena Simulation API'}
