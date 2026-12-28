# EasyPips API - self-contained, host anywhere. No Render database
# add-on, no Supabase: signals use the built-in SQLite store.
FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY api_pro.py strategy_b.py strategy_c.py strategy_d.py ./
# Persist signals by mounting a volume at /var/data
ENV EASYPIPS_DB_PATH=/var/data/easypips-signals.db PORT=8000
VOLUME ["/var/data"]
EXPOSE 8000
CMD ["python", "api_pro.py"]
