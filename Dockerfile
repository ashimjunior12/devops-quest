# DevOps Quest is a static site: serve it with nginx.
FROM nginx:1.27-alpine
COPY public/ /usr/share/nginx/html/
COPY index.html /usr/share/nginx/html/index.html
EXPOSE 80
HEALTHCHECK CMD wget -qO- http://localhost/ >/dev/null || exit 1
