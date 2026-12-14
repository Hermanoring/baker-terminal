import zipfile, re, sys
apk = r'D:\Baker\android\app\build\outputs\apk\release\app-release.apk'
z = zipfile.ZipFile(apk)
names = z.namelist()
print('=== APK 内主题/关键文件 ===')
for n in sorted(names):
    if 'ef-theme' in n or n.endswith('sw.js') or n.endswith('app.html') or n.endswith('index.html'):
        print('  %-52s %8d' % (n, z.getinfo(n).file_size))
try:
    d = z.read('assets/www/sw.js').decode('utf-8', 'ignore')
    m = re.search(r"VERSION = '([^']+)'", d)
    print('sw.js VERSION =', m.group(1) if m else 'NOT FOUND')
    print('PRECACHE 含 ef-theme:', './ef-theme.css' in d)
except KeyError:
    print('sw.js not found in apk')
try:
    h = z.read('assets/www/app.html').decode('utf-8', 'ignore')
    print('app.html 引用主题:', 'ef-theme.css' in h and 'ef-theme.js' in h)
except KeyError:
    pass
