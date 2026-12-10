"""Añade el juego al sitio existente sin sustituir la biblioteca."""
from pathlib import Path
import re
import sys

site = Path(sys.argv[1])
text = site.read_text()
include = 'include /etc/nginx/snippets/conecta4.conf;'
if include not in text:
    matches = list(re.finditer(r'(?m)^\s*server\s*\{', text))
    if len(matches) != 1:
        raise SystemExit('El sitio debe tener un solo bloque server; revisa NGINX_SITE.')
    end = matches[0].end()
    site.write_text(text[:end] + '\n    ' + include + text[end:])
print('Ruta /juego/ incluida en', site)
