# Версия pg_dump должна совпадать с базой из compose.yml.
FROM postgres:18-alpine
RUN apk add --no-cache age bash curl rsync rclone
COPY crontab /etc/crontabs/root
COPY files.sh daily.sh /opt/
RUN chmod +x /opt/*.sh
ENTRYPOINT []
CMD ["crond", "-f", "-l", "8"]
