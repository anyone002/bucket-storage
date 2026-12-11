const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const $ = (id) => document.getElementById(id);
const PENANDA = '.keep'; // file kosong agar folder tetap ada
const FORMAT = /\.(pdf|docx|xlsx|jpe?g)$/i;
const UKURAN_MAKS = 2 * 1024 * 1024;
let bucket = '', folder = '', admin = false;

// Mengambil data dari balasan Supabase, melempar error bila gagal
async function cek(janji) {
    const { data, error } = await janji;
    if (error) throw new Error(error.message);
    return data;
}

async function daftarBucket() {
    return (await cek(db.storage.listBuckets())).map((b) => b.name).sort();
}
async function isiPath(b, path) {
    return cek(db.storage.from(b).list(path, { limit: 1000, sortBy: { column: 'name', order: 'asc' } }));
}
// Di Supabase, folder tidak memiliki id
async function daftarFolder(b) {
    return (await isiPath(b, '')).filter((x) => x.id === null).map((x) => x.name);
}
async function daftarFile(b, f) {
    return (await isiPath(b, f)).filter((x) => x.id !== null && x.name !== PENANDA).map((x) => x.name);
}

function validasiNama(nama) {
    if (!/^[A-Za-z0-9_-]{1,50}$/.test(nama)) throw new Error('Nama hanya boleh huruf, angka, - dan _');
}

async function buatBaru(nama) {
    validasiNama(nama);
    if (!bucket) {
        await cek(db.storage.createBucket(nama, { public: true, fileSizeLimit: UKURAN_MAKS }));
    } else {
        await cek(db.storage.from(bucket).upload(`${nama}/${PENANDA}`, new Blob([''])));
    }
}

async function hapusBucket(nama) {
    for (const f of await daftarFolder(nama)) {
        const path = (await isiPath(nama, f)).map((x) => `${f}/${x.name}`);
        if (path.length) await cek(db.storage.from(nama).remove(path));
    }
    const sisa = (await isiPath(nama, '')).filter((x) => x.id !== null).map((x) => x.name);
    if (sisa.length) await cek(db.storage.from(nama).remove(sisa));
    await cek(db.storage.deleteBucket(nama));
}

async function uploadFile(berkas) {
    const nama = berkas.name.replace(/[^A-Za-z0-9._ -]/g, '_');
    if (!FORMAT.test(nama)) throw new Error(`${nama}: format harus PDF, DOCX, XLSX, atau JPG`);
    if (berkas.size > UKURAN_MAKS) throw new Error(`${nama}: ukuran maksimal 2 MB`);
    await cek(db.storage.from(bucket).upload(`${folder}/${nama}`, berkas));
}

async function jalankan(fungsi) {
    try { await fungsi(); } catch (e) { alert(e.message); }
    await tampil();
}

function buat(tag, teks, klik) {
    const el = document.createElement(tag);
    el.textContent = teks;
    if (klik) el.onclick = klik;
    return el;
}

function linkUnduh(b, f, file) {
    const a = buat('a', 'Unduh');
    a.href = db.storage.from(b).getPublicUrl(`${f}/${file}`, { download: file }).data.publicUrl;
    return a;
}

function buka(b, f) { bucket = b; folder = f; tampil(); }

async function tampil() {
    $('jejak').replaceChildren(buat('a', 'Semua Bucket', () => buka('', '')));
    if (bucket) $('jejak').append(' / ', buat('a', bucket, () => buka(bucket, '')));
    if (folder) $('jejak').append(' / ' + folder);

    $('tombolLogin').textContent = admin ? 'Logout' : 'Login Admin';
    $('aksi').hidden = !admin;
    $('tombolBaru').hidden = !!folder;
    $('tombolBaru').textContent = bucket ? '+ Folder Baru' : '+ Bucket Baru';
    $('areaUpload').hidden = !folder;

    let isi;
    try {
        isi = folder ? await daftarFile(bucket, folder) : bucket ? await daftarFolder(bucket) : await daftarBucket();
    } catch (e) {
        $('daftar').replaceChildren(buat('li', 'Gagal memuat: ' + e.message));
        return;
    }

    $('daftar').replaceChildren(...isi.map((nama) => {
        const li = document.createElement('li');
        if (folder) {
            li.append(buat('span', '📄 ' + nama), linkUnduh(bucket, folder, nama));
        } else if (bucket) {
            li.append(buat('a', '📁 ' + nama, () => buka(bucket, nama)));
        } else {
            li.append(buat('a', '🪣 ' + nama, () => buka(nama, '')));
            if (admin) {
                const hapus = buat('button', 'Hapus', () => {
                    if (confirm(`Hapus ${nama} beserta seluruh isinya?`)) jalankan(() => hapusBucket(nama));
                });
                hapus.className = 'hapus';
                li.append(hapus);
            }
        }
        return li;
    }));
    if (!isi.length) $('daftar').append(buat('li', 'Masih kosong'));
}

async function cari(q) {
    const hasil = [];
    for (const b of await daftarBucket()) {
        for (const f of await daftarFolder(b)) {
            for (const file of await daftarFile(b, f)) {
                if (file.toLowerCase().includes(q.toLowerCase())) hasil.push({ b, f, file });
            }
        }
    }
    return hasil;
}

$('formCari').onsubmit = async (e) => {
    e.preventDefault();
    const q = $('kataKunci').value.trim();
    if (!q) return buka('', '');
    try {
        const hasil = await cari(q);
        $('aksi').hidden = true;
        $('jejak').replaceChildren(buat('a', 'Semua Bucket', () => buka('', '')), ` / Hasil pencarian "${q}"`);
        $('daftar').replaceChildren(...hasil.map((h) => {
            const li = document.createElement('li');
            li.append(buat('span', `📄 ${h.file} — ${h.b}/${h.f}`), linkUnduh(h.b, h.f, h.file));
            return li;
        }));
        if (!hasil.length) $('daftar').append(buat('li', 'File tidak ditemukan'));
    } catch (err) { alert(err.message); }
};

$('tombolBaru').onclick = () => {
    const nama = prompt(bucket ? 'Nama folder:' : 'Nama bucket:');
    if (nama) jalankan(() => buatBaru(nama.trim()));
};

function upload(files) {
    jalankan(async () => { for (const f of files) await uploadFile(f); });
}
$('inputFile').onchange = (e) => { upload([...e.target.files]); e.target.value = ''; };

const area = $('areaUpload');
area.ondragover = (e) => { e.preventDefault(); area.classList.add('aktif'); };
area.ondragleave = () => area.classList.remove('aktif');
area.ondrop = (e) => {
    e.preventDefault();
    area.classList.remove('aktif');
    upload([...e.dataTransfer.files]);
};

$('tombolLogin').onclick = () => {
    if (!admin) return $('dialogLogin').showModal();
    jalankan(async () => { await cek(db.auth.signOut()); admin = false; });
};
$('batal').onclick = () => $('dialogLogin').close();
$('formLogin').onsubmit = (e) => {
    e.preventDefault();
    jalankan(async () => {
        await cek(db.auth.signInWithPassword({ email: $('email').value, password: $('password').value }));
        admin = true;
        $('password').value = '';
        $('dialogLogin').close();
    });
};

db.auth.getSession().then(({ data }) => { admin = !!data.session; tampil(); });
