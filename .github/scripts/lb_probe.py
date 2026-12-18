import sys, re
sys.path.insert(0, '.github/scripts')
import films_suggest as f
U = ['https://letterboxd.com/dave/list/official-top-250-narrative-feature-films/',
 'https://letterboxd.com/official/list/top-500-narrative-feature-films/',
 'https://letterboxd.com/letterboxd/list/top-500-narrative-feature-films/',
 'https://letterboxd.com/dave/list/letterboxd-top-500-narrative-feature-films/',
 'https://letterboxd.com/films/popular/this/week/', 'https://letterboxd.com/films/popular/',
 'https://letterboxd.com/lists/featured/', 'https://letterboxd.com/lists/popular/',
 'https://letterboxd.com/film/in-the-mood-for-love/', 'https://letterboxd.com/film/in-the-mood-for-love/similar/']
for u in U:
    b = f.fetch(u, tries=1)
    if not b: print('FAIL', u); continue
    print('OK', u, len(b), 'slugs', len(f.slugs_from(b)), f.slugs_from(b)[:5])
    print('   lists', sorted(set(re.findall(r'href="(/[a-z0-9_]+/list/[a-z0-9-]+/)"', b)))[:40])
    if '/film/in-the-mood' in u and not u.endswith('similar/'):
        it = f.film('in-the-mood-for-love'); print('   film', it)
