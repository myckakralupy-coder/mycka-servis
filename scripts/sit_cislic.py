"""Naučí malou síť poznat číslici na kolečku měřidla a zapíše ji do js/cislice_sit.js (čte ji js/cteni_kolecek.js v telefonu).

Učí se jen na kreslených kolečkách: číslice z volně dostupných písem, různé barvy, rámečky, pootočená kolečka, světlo, odlesky,
rozmazání. Žádné fotky zvenku. Síť má 18 600 vah (soubor 27 kB) a pustit to znovu je potřeba, jen když se má naučit něco nového:

    pip install numpy pillow opencv-python-headless fonttools brotli "jax[cpu]"
    npm install --prefix pisma @fontsource/barlow @fontsource/roboto @fontsource/arimo …   (jakákoli bezpatková písma z npm)
    python3 scripts/sit_cislic.py pisma
    python3 scripts/sit_cislic.py data bokem 3000 bokem.npz      písma, která síť při učení neuvidí – na zkoušku
    python3 scripts/sit_cislic.py data vse 60000 vse.npz
    python3 scripts/sit_cislic.py uc vse.npz bokem.npz vahy.npz 16       asi 10 minut na dvou jádrech
    python3 scripts/sit_cislic.py zapis vahy.npz js/cislice_sit.js
Pak `node test/test_meridla.mjs`.
"""
import base64, glob, json, os, subprocess, sys, time
import cv2, numpy as np


# ---------- Písma: číslice ze všech použitelných bezpatkových řezů, výška 64 bodů ----------
def pisma():
    from PIL import Image, ImageDraw, ImageFont
    from fontTools.ttLib import TTFont
    os.makedirs('pisma/ttf', exist_ok=True)
    for f in glob.glob('pisma/node_modules/@fontsource/*/files/*-latin-*-normal.woff2'):
        if '-latin-ext-' in f or int(f.split('-')[-2]) not in (400, 500, 600, 700): continue
        c = 'pisma/ttf/' + os.path.basename(f)[:-6] + '.ttf'
        if not os.path.exists(c):
            t = TTFont(f); t.flavor = None; t.save(c)
    sez = sorted(glob.glob('pisma/ttf/*.ttf'))
    syst = subprocess.run(['fc-list', ':', 'file', 'family', 'style'], capture_output=True, text=True).stdout.splitlines()
    for r in syst:
        f, zb = r.split(':', 1); z = zb.lower()
        if not f.endswith(('.ttf', '.otf')) or any(x in z for x in ('italic', 'oblique', 'serif', 'math', 'thin', 'extralight', 'black', 'symbol', 'emoji', 'icon', 'gothic')): continue
        if any(x in z for x in ('dejavu sans', 'liberation sans', 'liberation mono', 'freesans', 'freemono', 'gillius', 'inter', 'fira sans', 'dm sans', 'carlito', 'nimbus sans', 'tex gyre heros', 'tex gyre adventor', 'lato', 'noto sans mono', 'noto sans,', 'open sans', 'roboto', 'work sans', 'source sans')): sez.append(f)
    G, jmena = [], []
    for f in sorted(set(sez)):
        try:
            F = ImageFont.truetype(f, 100)
            b = F.getbbox('0', anchor='ls'); v = b[3] - b[1]
            F = ImageFont.truetype(f, max(10, round(100 * 64 / v)))
            bb = [F.getbbox(c, anchor='ls') for c in '0123456789']
            if max(abs((x[3] - x[1]) - 64) for x in bb) > 7 or max(abs(x[3]) for x in bb) > 5: continue   # starodávné číslice
            g = np.zeros((10, 96, 96), np.uint8)
            for i, c in enumerate('0123456789'):
                im = Image.new('L', (96, 96), 0); d = ImageDraw.Draw(im)
                d.text((48 - (bb[i][0] + bb[i][2]) / 2, 80), c, font=F, fill=255, anchor='ls'); g[i] = np.asarray(im)
            if g[0][40:56, 44:52].max() > 60 or g.reshape(10, -1).max(1).min() < 200: continue   # přeškrtnutá nula
            if any(np.array_equal(g, x) for x in G): continue
            G.append(g); jmena.append(os.path.basename(f))
        except Exception as e: print('!', f, e)
    np.savez_compressed('pisma/cislice.npz', g=np.stack(G), jmena=np.array(jmena)); print(len(G), 'řezů'); print(', '.join(jmena)[:1500])


# ---------- Okna 28 × 20 bodů s popiskem 0–9 nebo 10 = „tady číslice není“ ----------
cv2.setNumThreads(1)
D0 = 40            # výška číslice při kreslení
H, W = 28, 20      # okno; výška číslice v něm je 20 bodů
GLYF, JMENA, BOKEM, TRENINK = None, [], [], []
def nacti_pisma():
    global GLYF, JMENA, BOKEM, TRENINK
    z = np.load('pisma/cislice.npz'); GLYF = z['g']; JMENA = [str(x) for x in z['jmena']]
    BOKEM = [i for i, j in enumerate(JMENA) if any(x in j for x in ('overpass', 'titillium', 'DejaVuSans-Bold', 'FiraSans-Medium', 'barlow-semi-condensed-latin-600', 'texgyreheros-bold'))]   # písma jen na zkoušku
    TRENINK = [i for i in range(len(JMENA)) if i not in BOKEM]
PISMENA = None
def pismena():
    global PISMENA
    if PISMENA is None:
        from PIL import Image, ImageDraw, ImageFont
        F = ImageFont.truetype('/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf', 88); out = []
        for c in 'ACEFHJKLMNPRTUVWXYabcdefghkmnpqrtuvwxy³²/%()+-=*#.:;&<>':
            im = Image.new('L', (96, 96), 0); ImageDraw.Draw(im).text((48, 80), c, font=F, fill=255, anchor='ms'); out.append(np.asarray(im))
        PISMENA = np.stack(out)
    return PISMENA
def rada(rng, pisma):
    """Jedna řada koleček: (obrázek float 0–255, [(stred_x, cislice nebo None)], stred_y)."""
    p = int(rng.choice(pisma)); n = int(rng.integers(4, 10)); u = rng.random
    sir = rng.uniform(0.78, 1.22); tl = int(rng.choice([-1, 0, 0, 0, 1])); gl = []
    for c in range(10):
        g = GLYF[p][c]
        if tl: g = (cv2.dilate if tl > 0 else cv2.erode)(g, np.ones((3, 3), np.uint8))
        gl.append(cv2.resize(g, (max(8, int(96 * D0 / 64 * sir)), int(96 * D0 / 64)), interpolation=cv2.INTER_AREA).astype(np.float32) / 255)
    gh, gw = gl[0].shape; radek = 80 * D0 / 64 - D0 / 2   # střed číslice v obrázku písmene
    s0 = max(float((g.max(0) > 0.3).sum()) for g in gl); roz = s0 * rng.uniform(1.08, 1.9) if u() < 0.85 else s0 * rng.uniform(1.9, 2.4)
    okrajx = 70; L = int(n * roz + 2 * okrajx); V = 150; cy = V / 2
    svetle = u() < 0.55; deska = rng.uniform(20, 245)
    im = np.full((V, L), deska, np.float32)
    # okolí: pár náhodných čar a ploch
    for _ in range(int(rng.integers(0, 5))):
        a = (int(rng.integers(0, L)), int(rng.integers(0, V))); b = (int(rng.integers(0, L)), int(rng.integers(0, V))); cv2.line(im, a, b, float(rng.uniform(0, 255)), int(rng.integers(1, 5)))
    if u() < 0.4:
        for k, c in enumerate(rng.choice(len(pismena()), 6)):   # popisky nad nebo pod řadou
            g = cv2.resize(pismena()[c], (44, 44)).astype(np.float32) / 255; x = int(rng.integers(0, L - 44)); y = int(rng.choice([0, V - 44])); im[y:y + 44, x:x + 44] = im[y:y + 44, x:x + 44] * (1 - g) + rng.uniform(0, 255) * g
    ok_v = D0 * rng.uniform(1.12, 1.85); pv = D0 * rng.uniform(1.3, 1.9); mez = rng.uniform(0, max(0.5, roz - s0 * 1.04))
    ram = int(rng.integers(0, 5)); rb = float(rng.uniform(0, 255)); y0, y1 = int(cy - ok_v / 2), int(cy + ok_v / 2)
    vodorovne = u() < 0.5   # okénko přes celou řadu
    if vodorovne:
        b = float(rng.uniform(0, 60) if u() < 0.6 else rng.uniform(60, 255)); cv2.rectangle(im, (okrajx - 8, y0 - int(rng.integers(0, 8))), (L - okrajx + 8, y1 + int(rng.integers(0, 8))), b, -1)
    cerv = int(rng.integers(0, 4)) if u() < 0.7 else 0; cerv_plne = u() < 0.5; stredy = []
    bg = rng.uniform(170, 255) if svetle else rng.uniform(0, 70); fg = rng.uniform(0, 70) if svetle else rng.uniform(185, 255)
    vyp = rng.uniform(0, 0.55); sklon_cisel = 0
    for i in range(n):
        cx = okrajx + (i + 0.5) * roz; a, b = bg, fg
        if i >= n - cerv:
            if cerv_plne: a, b = rng.uniform(50, 120), rng.uniform(190, 255)
            elif svetle: b = rng.uniform(60, 130)
        a = a + rng.uniform(-12, 12)
        xa, xb = cx - (roz - mez) / 2, cx + (roz - mez) / 2; xi, xj = int(round(xa)), int(round(xb))
        bun = np.full((y1 - y0, max(6, xj - xi)), a, np.float32); bh, bw = bun.shape
        c = int(rng.integers(0, 10)); r = u(); pos = 0.0 if r < 0.45 else rng.uniform(-0.1, 0.1) if r < 0.8 else rng.uniform(-0.5, 0.5); dx = rng.uniform(-0.06, 0.06) * s0
        for k in (-1, 0, 1):
            g = gl[(c + k) % 10]; gy = (cy - y0) + (k + pos) * pv - radek; gx = (cx + dx - xi) - gw / 2
            M = np.float32([[1, 0, gx], [0, 1, gy]]); m = cv2.warpAffine(g, M, (bw, bh)); bun = bun * (1 - m) + b * m
        t = (np.arange(bh) - bh / 2) / (bh / 2); bun *= (1 - vyp * t * t)[:, None]
        im[y0:y1, max(0, xi):max(0, xi) + bw] = bun[:, :L - max(0, xi)]
        if ram: cv2.rectangle(im, (xi, y0), (xi + bw - 1, y1 - 1), rb, ram)
        stredy.append((cx + dx, c if abs(pos) * pv <= 0.3 * D0 else None, pos * pv))
    if u() < 0.2:   # čárky stupnice vedle posledního kolečka
        x = int(okrajx + n * roz - mez / 2 - 8)
        for y in np.arange(y0, y1, rng.uniform(4, 12)): cv2.line(im, (x, int(y)), (x + int(rng.integers(4, 10)), int(y)), fg, 1)
    # světlo, stín, odlesky
    yy, xx = np.mgrid[0:V, 0:L].astype(np.float32)
    im *= 1 + rng.uniform(-0.5, 0.5) * (xx / L - 0.5) + rng.uniform(-0.4, 0.4) * (yy / V - 0.5)
    for _ in range(int(rng.choice([0, 0, 1, 2]))):
        ox, oy, rx, ry = rng.uniform(0, L), rng.uniform(0, V), rng.uniform(8, 120), rng.uniform(6, 60)
        e = np.exp(-((xx - ox) / rx) ** 2 - ((yy - oy) / ry) ** 2); s = rng.uniform(0.15, 0.75); im = im * (1 - s * e) + (255 if u() < 0.75 else 0) * s * e
    if u() < 0.1:   # ostrá hrana stínu
        k = rng.uniform(-1, 1); im[(xx - rng.uniform(0, L)) + k * (yy - cy) > 0] *= rng.uniform(0.45, 0.8)
    return im, stredy, cy, roz
def prevod(rng, im, meritko):
    """Zmenší řadu na výšku číslice 20 × meritko, pootočí, rozmaže, zašumí. Vrací obrázek a převod bodů."""
    V, L = im.shape; k = meritko * 20 / D0; uh = np.deg2rad(rng.normal(0, 2.2)); sh = rng.uniform(-0.1, 0.1)
    v, l = int(V * k + 24), int(L * k + 24); A = np.array([[np.cos(uh), -np.sin(uh) + sh], [np.sin(uh), np.cos(uh)]]) * k
    t = np.array([l / 2, v / 2]) - A @ np.array([L / 2, V / 2]); M = np.hstack([A, t[:, None]]).astype(np.float32)
    s = rng.uniform(0, 0.7) / k
    if s > 0.4: im = cv2.GaussianBlur(im, (0, 0), s)
    o = cv2.warpAffine(im, M, (l, v), flags=cv2.INTER_AREA if k < 0.5 else cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    if rng.random() < 0.35:   # fotka zdálky
        z = rng.uniform(0.42, 0.95); o = cv2.resize(cv2.resize(o, None, fx=z, fy=z, interpolation=cv2.INTER_AREA), (l, v), interpolation=cv2.INTER_LINEAR)
    b = rng.uniform(0, 1.5)
    if b > 0.3: o = cv2.GaussianBlur(o, (0, 0), b)
    if rng.random() < 0.15:
        q = int(rng.integers(2, 6)); K = np.zeros((q, q), np.float32); (K.__setitem__((q // 2, slice(None)), 1) if rng.random() < 0.5 else np.fill_diagonal(K, 1)); o = cv2.filter2D(o, -1, K / K.sum())
    o = (o - 128) * rng.uniform(0.35, 1.15) + 128 + rng.uniform(-35, 35); o = np.clip(o + rng.normal(0, rng.uniform(0, 9), o.shape), 0, 255)
    g = rng.uniform(0.7, 1.4); o = (255 * (o / 255) ** g).astype(np.uint8)
    if rng.random() < 0.5: o = cv2.imdecode(cv2.imencode('.jpg', o, [cv2.IMWRITE_JPEG_QUALITY, int(rng.integers(30, 95))])[1], 0)
    return o, lambda x, y: M @ np.array([x, y, 1], np.float32)
def okna(rng, pisma):
    X, Y = [], []
    im, st, cy, roz = rada(rng, pisma); m = rng.uniform(0.88, 1.14); o, f = prevod(rng, im, m); R = roz * m * 20 / D0
    def okno(o, x, y):
        a = cv2.getRectSubPix(o, (W, H), (float(x), float(y))); return a
    body = [f(x, cy) for x, _, _ in st]
    for (x, c, p), (u, v) in zip(st, body):
        if c is None: continue
        X.append(okno(o, u - 0.5 + rng.uniform(-2.2, 2.2), v - 0.5 + rng.uniform(-2.6, 2.6))); Y.append(c)
    mez = max(4.5, 0.37 * R); n = len(Y); i = 0
    while i < max(4, n):
        x, y = rng.uniform(0, o.shape[1]), rng.uniform(0, o.shape[0]) if rng.random() < 0.35 else body[0][1] + (body[-1][1] - body[0][1]) * rng.random() + rng.uniform(-3, 3)
        i += 1
        d = [(abs(u - x), abs(v + p * m * 20 / D0 - y), abs(v - y)) for (_, _, p), (u, v) in zip(st, body)]
        if any(a < mez and (b < 8.5 or c < 8.5) for a, b, c in d): continue
        X.append(okno(o, x - 0.5, y - 0.5)); Y.append(10)
    if rng.random() < 0.6:   # špatné měřítko
        m2 = rng.uniform(0.35, 0.66) if rng.random() < 0.5 else rng.uniform(1.5, 2.6); o2, f2 = prevod(rng, im, m2)
        for k in rng.choice(len(st), 3): x, y = f2(st[k][0], cy); X.append(okno(o2, x + rng.uniform(-3, 3), y + rng.uniform(-4, 4))); Y.append(10)
    return X, Y
def davka(arg):
    nacti_pisma(); semeno, n, jaka = arg; rng = np.random.default_rng(semeno); X, Y = [], []
    for _ in range(n):
        a, b = okna(rng, TRENINK if jaka == 'trenink' else BOKEM if jaka == 'bokem' else list(range(len(JMENA)))); X += a; Y += b
    return np.stack(X).astype(np.uint8), np.array(Y, np.uint8)

def data(jaka, n, out):
    from multiprocessing import Pool
    po = 250; zaklad = {'trenink': 1, 'bokem': 2, 'vse': 3}[jaka] * 100000
    with Pool(2) as p: r = p.map(davka, [(zaklad + i, po, jaka) for i in range(n // po)])
    X = np.concatenate([a for a, _ in r]); Y = np.concatenate([b for _, b in r]); np.savez(out, X=X, Y=Y); print(jaka, X.shape, np.bincount(Y))


# ---------- Učení ----------
def uc(d, kontrola, out, epoch):
    import jax, jax.numpy as jnp
    PLOCHA = 4 * 2   # 28×20 → (5,/2) 12×8 → (3) 10×6 → (3,/2) 4×2
    z = np.load(d); X, Y = z['X'], z['Y'].astype(np.int32); k = np.load(kontrola); XK, YK = k['X'], k['Y'].astype(np.int32)
    def norm(x): x = x.astype(jnp.float32); m = x.mean((1, 2), keepdims=True); s = jnp.sqrt(((x - m) ** 2).mean((1, 2), keepdims=True)); return ((x - m) / (s + 6.0))[..., None]
    K = [10, 20, 32]; SK = 40
    def init(key):
        r = jax.random.split(key, 5); he = lambda kk, s, f: jax.random.normal(kk, s) * np.sqrt(2 / f)
        return dict(c1=he(r[0], (5, 5, 1, K[0]), 25), b1=jnp.zeros(K[0]), c2=he(r[1], (3, 3, K[0], K[1]), 9 * K[0]), b2=jnp.zeros(K[1]), c3=he(r[2], (3, 3, K[1], K[2]), 9 * K[1]), b3=jnp.zeros(K[2]),
                    d1=he(r[3], (PLOCHA * K[2], SK), PLOCHA * K[2]), e1=jnp.zeros(SK), d2=he(r[4], (SK, 11), SK) * 0.5, e2=jnp.zeros(11))
    conv = lambda x, w, s: jax.lax.conv_general_dilated(x, w, (s, s), 'VALID', dimension_numbers=('NHWC', 'HWIO', 'NHWC'))
    def vpred(p, x, key=None):
        x = jax.nn.relu(conv(x, p['c1'], 2) + p['b1']); x = jax.nn.relu(conv(x, p['c2'], 1) + p['b2']); x = jax.nn.relu(conv(x, p['c3'], 2) + p['b3']); x = x.reshape(x.shape[0], -1)
        if key is not None: x = x * jax.random.bernoulli(key, 0.85, x.shape) / 0.85
        x = jax.nn.relu(x @ p['d1'] + p['e1']); return x @ p['d2'] + p['e2']
    def ztrata(p, x, y, key): l = jax.nn.log_softmax(vpred(p, norm(x), key)); t = jax.nn.one_hot(y, 11) * 0.97 + 0.03 / 11; return -(t * l).sum(1).mean() + 1e-5 * sum((v ** 2).sum() for n, v in p.items() if n[0] in 'cd')
    @jax.jit
    def krok(p, m, v, i, lr, x, y, key):
        g = jax.grad(ztrata)(p, x, y, key); m = jax.tree.map(lambda a, b: 0.9 * a + 0.1 * b, m, g); v = jax.tree.map(lambda a, b: 0.999 * a + 0.001 * b * b, v, g)
        return jax.tree.map(lambda a, b, c: a - lr * (b / (1 - 0.9 ** i)) / (jnp.sqrt(c / (1 - 0.999 ** i)) + 1e-7), p, m, v), m, v
    odhad = jax.jit(lambda p, x: jax.nn.softmax(vpred(p, norm(x))))
    def zkus(p, X, Y):
        P = np.concatenate([np.asarray(odhad(p, X[i:i + 4096])) for i in range(0, len(X), 4096)]); c = P.argmax(1); je = Y < 10
        jiste = je & (P.max(1) > 0.9) & (c < 10); return f"číslice {np.mean(c[je] == Y[je]):.4f}, nic {np.mean(c[~je] == 10):.4f}, jistých {jiste.sum() / je.sum():.3f} a z nich správně {np.mean(c[jiste] == Y[jiste]):.4f}"
    key = jax.random.PRNGKey(0); p = init(key); m = jax.tree.map(jnp.zeros_like, p); v = jax.tree.map(jnp.zeros_like, p); B = 512; n = len(X) // B; rng = np.random.default_rng(1); i = 0; celkem = epoch * n
    print('vah', sum(int(np.prod(a.shape)) for a in p.values()), 'oken', len(X), flush=True)
    for e in range(epoch):
        t = time.time(); por = rng.permutation(len(X))
        for j in range(n):
            i += 1; lr = 2e-3 * min(1, i / 500) * 0.5 * (1 + np.cos(np.pi * i / celkem)) + 1e-6; s = por[j * B:(j + 1) * B]; key, kk = jax.random.split(key); p, m, v = krok(p, m, v, i, lr, X[s], Y[s], kk)
        if e % 3 == 2 or e == epoch - 1 or e == 0: print(e + 1, f'{time.time() - t:.0f} s', zkus(p, XK, YK), flush=True)
    np.savez(out, **{a: np.asarray(b) for a, b in p.items()})


# ---------- Zápis do appky: celá čísla −127…127 v base64, měřítko zvlášť pro každý výstup ----------
def zapis(vahy, out):
    p = dict(np.load(vahy))
    vrstvy, data = [], b''; q = {}
    for n in ['c1', 'b1', 'c2', 'b2', 'c3', 'b3', 'd1', 'e1', 'd2', 'e2']:
        a = p[n].astype(np.float32)
        if n[0] in 'cd':   # zvlášť měřítko pro každý výstup
            ax = tuple(range(a.ndim - 1)); m = np.abs(a).max(ax) / 127 + 1e-12; c = np.round(a / m).astype(np.int8); q[n] = c * m
            vrstvy.append([n, list(a.shape), [float(f'{x:.5g}') for x in m]]); data += c.tobytes()
        else: q[n] = np.array([float(f'{x:.5g}') for x in a]); vrstvy.append([n, list(a.shape), [float(x) for x in q[n]]])
    b = base64.b64encode(data).decode()
    open(out, 'w', encoding='utf8').write("""// Váhy malé sítě, která pozná číslici na kolečku měřidla (js/cteni_kolecek.js). Soubor vyrobil scripts/sit_cislic.py, ručně se neupravuje.
// Učila se jen na kreslených číslicích z volně dostupných písem, žádné fotky zvenku.
export const VRSTVY = """ + json.dumps(vrstvy, separators=(',', ':')) + ";\nexport const VAHY = '" + b + "';\n")
    print(out, round(os.path.getsize(out) / 1024, 1), 'kB')


if __name__ == '__main__':
    co, arg = sys.argv[1], sys.argv[2:]
    if co == 'pisma': pisma()
    elif co == 'data': data(arg[0], int(arg[1]), arg[2])
    elif co == 'uc': uc(arg[0], arg[1], arg[2], int(arg[3]))
    elif co == 'zapis': zapis(*arg)
