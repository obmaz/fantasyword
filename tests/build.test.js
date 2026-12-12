const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { build } = require('../tools/build');

function fixture(t) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fantasy-build-'));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    for (const folder of ['scripts', 'styles', 'data', 'images', 'docs', 'tests'])
        fs.mkdirSync(path.join(root, folder));
    fs.writeFileSync(path.join(root, 'index.html'), '<script src="scripts/app.js"></script>');
    fs.writeFileSync(path.join(root, 'CNAME'), 'example.test');
    fs.writeFileSync(path.join(root, 'favicon.ico'), 'favicon');
    fs.writeFileSync(path.join(root, 'manifest.webmanifest'), '{}');
    fs.writeFileSync(
        path.join(root, 'sw.js'),
        "const APP_VERSION = '__BUILD_VERSION__'; const PRECACHE_ASSETS = ['index.html'];"
    );
    fs.writeFileSync(path.join(root, 'scripts/app.js'), 'const answer = 42;');
    fs.writeFileSync(path.join(root, 'data/music.mp3'), 'music');
    fs.writeFileSync(path.join(root, 'docs/review.md'), 'private development note');
    fs.writeFileSync(path.join(root, 'package.json'), '{}');
    return root;
}

test('빌드는 런타임 원본과 동적 음악을 보존하고 개발 파일을 제외한다', (t) => {
    const root = fixture(t);
    const { output, manifest } = build(root);
    for (const [relative, hash] of Object.entries(manifest)) {
        const content = fs.readFileSync(path.join(output, relative));
        assert.equal(crypto.createHash('sha256').update(content).digest('hex'), hash);
        if (!['index.html', 'sw.js'].includes(relative))
            assert.deepEqual(content, fs.readFileSync(path.join(root, relative)));
    }
    assert.equal(
        fs.readFileSync(path.join(output, 'index.html'), 'utf8'),
        `<script src="scripts/app.js?v=${manifest['scripts/app.js'].slice(0, 12)}"></script>`
    );
    assert.ok(manifest['data/music.mp3']);
    assert.ok(fs.existsSync(path.join(output, '.nojekyll')));
    assert.equal(fs.existsSync(path.join(output, 'docs')), false);
    assert.equal(fs.existsSync(path.join(output, 'package.json')), false);
});

test('재빌드는 삭제된 에셋을 남기지 않으며 같은 소스의 manifest가 동일하다', (t) => {
    const root = fixture(t);
    const first = build(root);
    const before = fs.readFileSync(path.join(first.output, 'build-manifest.json'), 'utf8');
    fs.writeFileSync(path.join(first.output, 'obsolete.js'), 'old');
    build(root);
    assert.equal(fs.existsSync(path.join(first.output, 'obsolete.js')), false);
    assert.equal(fs.readFileSync(path.join(first.output, 'build-manifest.json'), 'utf8'), before);
});

test('PWA 캐시는 런타임 변경에 따라 갱신하고 음악·개발 파일은 사전 저장하지 않는다', (t) => {
    const root = fixture(t);
    const first = build(root);
    const before = fs.readFileSync(path.join(first.output, 'sw.js'), 'utf8');
    assert.ok(!before.includes('__BUILD_VERSION__'));
    assert.ok(before.includes(`scripts/app.js?v=${first.manifest['scripts/app.js'].slice(0, 12)}`));
    assert.ok(before.includes('manifest.webmanifest?v='));
    assert.ok(!before.includes('music.mp3'));
    assert.ok(!before.includes('review.md'));
    fs.writeFileSync(path.join(root, 'scripts/app.js'), 'const answer = 43;');
    const second = build(root);
    const after = fs.readFileSync(path.join(second.output, 'sw.js'), 'utf8');
    assert.notEqual(before, after);
    assert.notEqual(
        before.match(/APP_VERSION = '([^']+)'/)[1],
        after.match(/APP_VERSION = '([^']+)'/)[1]
    );
});

test('HTML 참조가 배포 파일에 없으면 빌드를 실패시킨다', (t) => {
    const root = fixture(t);
    fs.writeFileSync(path.join(root, 'index.html'), '<script src="missing.js"></script>');
    assert.throws(() => build(root), /빌드 에셋 누락/);
});

test('파비콘 ICO와 PNG는 배포되고 HTML 참조에 내용 해시를 붙인다', (t) => {
    const root = fixture(t);
    fs.writeFileSync(path.join(root, 'images/icon.png'), 'png icon');
    fs.writeFileSync(
        path.join(root, 'index.html'),
        '<link rel="icon" href="favicon.ico"><link rel="apple-touch-icon" href="images/icon.png">'
    );
    const { output, manifest } = build(root);
    const html = fs.readFileSync(path.join(output, 'index.html'), 'utf8');
    for (const asset of ['favicon.ico', 'images/icon.png']) {
        assert.ok(manifest[asset]);
        assert.ok(html.includes(`${asset}?v=${manifest[asset].slice(0, 12)}`));
        assert.deepEqual(
            fs.readFileSync(path.join(output, asset)),
            fs.readFileSync(path.join(root, asset))
        );
    }
});

test('이미지 변경은 CSS와 HTML의 캐시 버전을 갱신하고 원본/외부 URL은 보존한다', (t) => {
    const root = fixture(t);
    const html = '<link href="styles/theme.css"><script src="scripts/app.js"></script>';
    const css = `.logo { background: url('../images/logo.webp'); } .embedded { background: url('data:image/svg+xml,%3Csvg%3E'); }`;
    fs.writeFileSync(path.join(root, 'index.html'), html);
    fs.writeFileSync(path.join(root, 'styles/theme.css'), css);
    fs.writeFileSync(path.join(root, 'images/logo.webp'), 'first image');
    const first = build(root);
    const firstHtml = fs.readFileSync(path.join(first.output, 'index.html'), 'utf8');
    const firstCss = fs.readFileSync(path.join(first.output, 'styles/theme.css'), 'utf8');
    assert.ok(
        firstHtml.includes(`styles/theme.css?v=${first.manifest['styles/theme.css'].slice(0, 12)}`)
    );
    assert.ok(
        firstCss.includes(
            `../images/logo.webp?v=${first.manifest['images/logo.webp'].slice(0, 12)}`
        )
    );
    assert.ok(firstCss.includes("url('data:image/svg+xml,%3Csvg%3E')"));
    fs.writeFileSync(path.join(root, 'images/logo.webp'), 'updated image');
    const second = build(root);
    const secondHtml = fs.readFileSync(path.join(second.output, 'index.html'), 'utf8');
    const secondCss = fs.readFileSync(path.join(second.output, 'styles/theme.css'), 'utf8');
    assert.notEqual(secondHtml, firstHtml);
    assert.notEqual(secondCss, firstCss);
    assert.ok(
        secondHtml.includes(
            `styles/theme.css?v=${second.manifest['styles/theme.css'].slice(0, 12)}`
        )
    );
    assert.equal(second.manifest['scripts/app.js'], first.manifest['scripts/app.js']);
    assert.equal(fs.readFileSync(path.join(root, 'index.html'), 'utf8'), html);
    assert.equal(fs.readFileSync(path.join(root, 'styles/theme.css'), 'utf8'), css);
});

test('dist가 다른 폴더를 가리키면 삭제 전에 빌드를 거부한다', (t) => {
    const root = fixture(t);
    const external = path.join(root, 'keep');
    fs.mkdirSync(external);
    fs.writeFileSync(path.join(external, 'sentinel.txt'), 'keep');
    fs.symlinkSync(
        external,
        path.join(root, 'dist'),
        process.platform === 'win32' ? 'junction' : 'dir'
    );
    assert.throws(() => build(root), /dist 링크/);
    assert.equal(fs.readFileSync(path.join(external, 'sentinel.txt'), 'utf8'), 'keep');
});

test('설치 시 해시 URL은 HTTP 캐시를 재사용하고 고정 URL은 갱신한다', async () => {
    const worker = fs.readFileSync(path.join(__dirname, '../sw.js'), 'utf8');
    const events = {};
    let requests;
    require('node:vm').runInNewContext(
        worker.replace("['index.html']", "['index.html', 'scripts/app.js?v=abc']"),
        {
            self: {
                addEventListener(name, handler) {
                    events[name] = handler;
                },
            },
            caches: {
                async open() {
                    return {
                        addAll(list) {
                            requests = list;
                        },
                    };
                },
            },
            Request: class {
                constructor(url, options) {
                    this.url = url;
                    this.cache = options.cache;
                }
            },
        }
    );
    let installation;
    events.install({
        waitUntil(promise) {
            installation = promise;
        },
    });
    await installation;
    assert.equal(requests[0].cache, 'reload');
    assert.equal(requests[1].cache, 'force-cache');
});

test('새 워커는 페이지 이동 시 HTML을 재검증하고 오프라인에서 같은 버전을 연다', async () => {
    const scope = 'https://example.org/';
    const saved = new Map();
    let handle;
    let offline = false;
    let cacheMode;
    require('node:vm').runInNewContext(fs.readFileSync(path.join(__dirname, '../sw.js'), 'utf8'), {
        URL,
        self: {
            location: { origin: new URL(scope).origin },
            registration: { scope },
            addEventListener(name, handler) {
                if (name === 'fetch') handle = handler;
            },
        },
        caches: {
            open: async () => ({
                put: (key, value) => saved.set(key, value),
                match: (key) => saved.get(key),
            }),
        },
        async fetch(request, options) {
            if (offline) throw new Error('offline');
            cacheMode = options?.cache;
            return new Response('new version');
        },
    });
    const navigate = () => {
        let result;
        handle({
            request: { url: scope, method: 'GET', mode: 'navigate', headers: new Headers() },
            respondWith(response) {
                result = response;
            },
        });
        return result;
    };
    assert.equal(await (await navigate()).text(), 'new version');
    assert.equal(cacheMode, 'no-cache');
    offline = true;
    assert.equal(await (await navigate()).text(), 'new version');
});
