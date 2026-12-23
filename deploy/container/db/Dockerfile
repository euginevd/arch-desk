# db: the database, with its daily backup running beside it. It also restores a backup, and makes the
# keys an install needs. Build from the repo root:
#   docker build -f deploy/container/db/Dockerfile .

# Runs on the building machine's own chip. What comes out is only text and empty folders.
FROM --platform=$BUILDPLATFORM postgres:17.12-bookworm@sha256:b05ed042e6779f57c6a9b67eb475035c254a7ac8b6dfb1280491aa5bd83da3b8 AS files
COPY package.json /in/
COPY apps/api/migrations /in/migrations
# 1000 owns the uploaded files. The database's tools need whoever runs them to have a name.
RUN echo 'desk:x:1000:1000::/tmp:/usr/sbin/nologin' >> /etc/passwd \
  && echo 'desk:x:1000:' >> /etc/group \
  && mkdir -p /out/desk /out/empty \
  && sed -n 's/^  "version": "\(.*\)",$/\1/p' /in/package.json > /out/desk/version \
  && ls /in/migrations > /out/desk/migrations \
  && test -s /out/desk/version \
  && printf '#!/usr/bin/env bash\nexec bash /desk/run.sh "$@"\n' > /out/backup \
  && chmod 755 /out/backup

FROM postgres:17.12-bookworm@sha256:b05ed042e6779f57c6a9b67eb475035c254a7ac8b6dfb1280491aa5bd83da3b8
# The database's image uses this to stop being root. Nothing here ever is, so it goes.
USER root
RUN rm /usr/local/bin/gosu
COPY --from=files /etc/passwd /etc/group /etc/
COPY --from=files /out/desk /desk
# docker compose exec db backup now
COPY --from=files /out/backup /usr/local/bin/backup
COPY --from=files --chown=1000:1000 /out/empty /database
COPY --from=files --chown=1000:1000 /out/empty /keys
COPY --from=files --chown=1000:1000 /out/empty /backups
COPY --from=files --chown=1000:1000 /out/empty /scratch
COPY --from=files --chown=1000:1000 /out/empty /data/files
COPY deploy/container/db/*.sh deploy/container/db/pg_hba.conf /desk/
ENV PGDATA=/database
USER 1000:1000
# Ready once it's answering, the app's user is there, and any backup before an upgrade is made.
HEALTHCHECK --interval=5s --timeout=5s --retries=20 --start-period=10m --start-interval=1s CMD ["bash", "-c", "test -f /tmp/ready && pg_isready -q -h 127.0.0.1"]
ENTRYPOINT ["bash", "/desk/run.sh"]
CMD ["serve"]
