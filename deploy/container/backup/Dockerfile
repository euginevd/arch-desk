# Backups and restores, and the keys an install makes for itself. It's the database's own image, so
# its tools always match the database. Build from the repo root:
#   docker build -f deploy/container/backup/Dockerfile .

# Runs on the building machine's own chip. What comes out is only text and empty folders.
FROM --platform=$BUILDPLATFORM postgres:17.11-bookworm@sha256:665dc7b37ac52a17e298511414c21d23ffa4e6a6ef6225b3e5d59c7afb35e994 AS files
COPY package.json /in/
COPY apps/api/migrations /in/migrations
# 1000 owns the uploaded files. The database's tools need whoever runs them to have a name.
RUN echo 'desk:x:1000:1000::/tmp:/usr/sbin/nologin' >> /etc/passwd \
  && echo 'desk:x:1000:' >> /etc/group \
  && mkdir -p /out/desk /out/empty \
  && sed -n 's/^  "version": "\(.*\)",$/\1/p' /in/package.json > /out/desk/version \
  && ls /in/migrations > /out/desk/migrations \
  && test -s /out/desk/version

FROM postgres:17.11-bookworm@sha256:665dc7b37ac52a17e298511414c21d23ffa4e6a6ef6225b3e5d59c7afb35e994
COPY --from=files /etc/passwd /etc/group /etc/
COPY --from=files /out/desk /desk
COPY --from=files --chown=1000:1000 /out/empty /keys
COPY --from=files --chown=1000:1000 /out/empty /backups
COPY --from=files --chown=1000:1000 /out/empty /scratch
COPY --from=files --chown=1000:1000 /out/empty /data/files
COPY deploy/container/backup/*.sh /desk/
USER 1000:1000
HEALTHCHECK --interval=30s --timeout=10s --start-period=10m --start-interval=2s CMD ["bash", "/desk/health.sh"]
ENTRYPOINT ["bash", "/desk/run.sh"]
CMD ["schedule"]
