FROM python:3.12-alpine
RUN pip install --no-cache-dir uptime-kuma-api==1.2.1
COPY provision.py /provision.py
CMD ["python", "-u", "/provision.py"]
