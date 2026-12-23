const TEMPLATES = {
    General: '/templates/ptw-original/general.png',
	'Hot Work': '/templates/ptw-original/hot-work.png',
	'Working at Height': '/templates/ptw-original/working-at-height.png',
	'Confined Space': '/templates/ptw-original/confined-space.png',
	Lifting: '/templates/ptw-original/lifting.png'
};

export function originalTemplateKey(r) {
    if (r?.type === 'General') return 'General';
    if (/^High[- ]Risk$/i.test(r?.type ?? '') && r.sub !== 'General' && Object.hasOwn(TEMPLATES, r.sub)) return r.sub;
    return null;
}

function loadImage(src) {
    return new Promise((resolve, reject) => {
        const im = new Image();
        im.onload = () => resolve(im);
        im.onerror = reject;
        im.src = src;
    });
}

const dt = (v) => (v ? String(v).replace('T', ' ').replace(/\.\d+Z$|Z$/, ' UTC') : '');

function jpegPdf(dataUrl, width, height, pw, ph) {
    const bin = atob(dataUrl.split(',')[1]);
    const enc = new TextEncoder();
    const parts = [];
    const offsets = [0];
    let pos = 0;
    const push = (v) => {
        const b = typeof v === 'string' ? enc.encode(v) : v;
        parts.push(b);
        pos += b.length;
    };
    const obj = (n, body) => {
        offsets[n] = pos;
        push(`${n} 0 obj\n`);
        push(body);
        push('\nendobj\n');
    };
    push('%PDF-1.4\n');
	obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
	obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
	obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`);
	offsets[4] = pos;
	push(`4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${bin.length} >>\nstream\n`);
	push(Uint8Array.from(bin, (ch) => ch.charCodeAt(0)));
	push('\nendstream\nendobj\n');
	const stream = `q ${pw} 0 0 ${ph} 0 0 cm /Im0 Do Q\n`;
	obj(5, `<< /Length ${stream.length} >>\nstream\n${stream}endstream`);
	const xref = pos;
	push('xref\n0 6\n0000000000 65535 f \n');
	for (let i = 1; i <= 5; i++) push(String(offsets[i]).padStart(10, '0') + ' 00000 n \n');
	push(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
	return new Blob(parts, { type: 'application/pdf' });
}

export async function exportOriginalPtw(r) {
	const key = originalTemplateKey(r);
	if (!key) throw new Error('No matching original permit template for this permit type.');
	const bg = await loadImage(TEMPLATES[key]);
	const c = document.createElement('canvas');
	c.width = bg.width;
	c.height = bg.height;
	const g = c.getContext('2d');
	g.drawImage(bg, 0, 0);
	const landscape = key === 'General';
	const W = landscape ? 1024 : 768;
	const H = landscape ? 724 : 1024;
	g.scale(c.width / W, c.height / H);
	g.fillStyle = '#163b54';
	g.font = '9px Arial';
	g.textBaseline = 'top';

	const t = (v, x, y, w = 120, h = 12) => {
		if (v === undefined || v === null || v === '') return;
		g.save();
		g.beginPath();
		g.rect(x, y, w, h);
		g.clip();
		let line = '';
		let yy = y;
		for (const word of String(v).split(/\s+/)) {
			if (g.measureText(`${line} ${word}`).width > w && line) {
				g.fillText(line, x, yy);
				yy += 10;
				line = word;
			} else line += (line ? ' ' : '') + word;
		}
		g.fillText(line, x, yy);
		g.restore();
	};
	const sig = async (v, x, y, w, h) => {
		if (!v || !/^data:image\/(png|jpeg|webp);base64,/i.test(v)) return;
		try {
			const im = await loadImage(v);
			const f = Math.min(w / im.width, h / im.height);
			g.drawImage(im, x, y, im.width * f, im.height * f);
		} catch {
			// an unreadable signature is left blank
		}
	};

	const pe = r.engineerSignature ? r.engineerName : '';
	const ss = r.verificationSignature ? r.verifiedBy : '';
	const co = r.contractorSignature ? r.supervisorName : '';
	const company = r.contractorName;
	const loc = [r.site, r.area].filter(Boolean).join(' / ');
	const closed = r.closedAt && r.closureSignature;

	t(`SYSTEM RECORD COPY — ${r.status || 'Unknown'} | ${r.no || ''}`, 25, 18, W - 50, 14);
	if (key === 'General') {
		t(r.scope, 29, 145, 270, 80);
		t(r.no, 309, 146, 310);
		t(dt(r.vfrom), 334, 176, 110);
		t(dt(r.vto), 470, 176, 155);
		t(pe, 680, 162, 275);
		t(pe ? dt(r.reviewedAt) : '', 690, 219, 130);
		await sig(r.engineerSignature, 852, 198, 105, 29);
		t(ss, 680, 254, 275);
		t(ss ? 'SHE' : '', 698, 269, 245);
		t(ss ? 'Site Safety Supervisor' : '', 688, 284, 260);
		t(ss ? dt(r.verifiedAt) : '', 690, 312, 130);
		await sig(r.verificationSignature, 852, 290, 105, 29);
		t(ss, 680, 356, 275);
		t(ss ? 'SHE' : '', 698, 371, 245);
		t(ss ? 'Site Safety Supervisor' : '', 688, 386, 260);
		t(ss ? dt(r.verifiedAt) : '', 690, 400, 135);
		await sig(r.verificationSignature, 825, 365, 130, 45);
		t(company, 785, 473, 175);
		t(co, 680, 488, 275);
		t(co ? dt(r.submittedAt) : '', 690, 530, 130);
		await sig(r.contractorSignature, 852, 510, 105, 32);
		if (closed) {
			t(r.closedBy, 680, 589, 275);
			t(dt(r.closedAt), 690, 639, 130);
			await sig(r.closureSignature, 852, 616, 105, 31);
		}
	} else if (key === 'Hot Work') {
		t(r.date, 630, 239, 48);
		t(`${dt(r.vfrom)} — ${dt(r.vto)}`, 316, 269, 352, 24);
		t(loc, 316, 309, 352, 25);
		t(company, 316, 353, 352, 25);
		t(co, 148, 832, 205);
		await sig(r.contractorSignature, 120, 760, 205, 38);
		t(ss, 485, 825, 194);
		await sig(r.verificationSignature, 440, 760, 205, 38);
		t(pe, 470, 856, 205);
		await sig(r.engineerSignature, 440, 850, 205, 32);
	} else if (key === 'Working at Height') {
		t(pe, 244, 327, 230);
		t(company, 218, 345, 150);
		t(co, 516, 345, 186);
		t(loc, 345, 360, 190);
		t(r.date, 613, 360, 90);
		t(r.scope, 166, 375, 535);
		t(r.controlMeasure, 82, 640, 610, 30);
		t(co, 131, 711, 322);
		await sig(r.contractorSignature, 484, 697, 105, 24);
		t(co ? dt(r.submittedAt) : '', 622, 710, 80);
		t(pe, 167, 743, 287);
		await sig(r.engineerSignature, 484, 729, 105, 24);
		t(ss, 151, 757, 300);
		await sig(r.verificationSignature, 484, 745, 105, 23);
		t(ss ? dt(r.verifiedAt) : '', 622, 756, 80);
		if (closed) {
			t(dt(r.closedAt), 101, 800, 160);
			t(r.closedBy, 522, 800, 180);
		}
	} else if (key === 'Confined Space') {
		t(pe, 240, 198, 225);
		t(company, 120, 211, 136);
		t(co, 368, 211, 145);
		t(r.date, 100, 225, 70);
		t(dt(r.vfrom), 225, 225, 78);
		t(dt(r.vto), 379, 225, 78);
		t(loc, 535, 225, 170);
		t(r.scope, 160, 237, 545);
		t(pe, 156, 789, 292);
		await sig(r.engineerSignature, 476, 777, 105, 20);
		t(co, 119, 801, 329);
		await sig(r.contractorSignature, 476, 789, 105, 20);
		t(ss, 145, 813, 303);
		await sig(r.verificationSignature, 476, 801, 105, 20);
		if (closed) {
			t(dt(r.closedAt), 91, 850, 165);
			t(r.closedBy, 550, 850, 155);
		}
	} else if (key === 'Lifting') {
		t(company, 112, 212, 137);
		t(co, 356, 212, 142);
		t(r.date, 95, 226, 142);
		t(dt(r.vfrom), 299, 226, 105);
		t(loc, 520, 226, 185);
		t(r.scope, 148, 241, 557);
		t(r.scope, 70, 319, 635, 60);
		t(r.reviewReason, 70, 630, 635, 25);
		t(pe, 155, 745, 290);
		await sig(r.engineerSignature, 470, 732, 110, 20);
		t(co, 126, 759, 319);
		await sig(r.contractorSignature, 470, 746, 110, 20);
		t(ss, 144, 773, 301);
		await sig(r.verificationSignature, 470, 760, 110, 20);
		if (closed) {
			t(dt(r.closedAt), 102, 818, 130);
			t(r.closedBy, 550, 818, 155);
		}
	}

	const jpeg = c.toDataURL('image/jpeg', 0.92);
	const blob = jpegPdf(jpeg, c.width, c.height, landscape ? 841.92 : 595.32, landscape ? 595.32 : 841.92);
	const url = URL.createObjectURL(blob);
	const a = Object.assign(document.createElement('a'), {
		href: url,
		download: `${String(r.no || 'PTW')}_${key}_record-copy.pdf`.replace(/[^a-zA-Z0-9_.-]/g, '_')
	});
	document.body.appendChild(a);
	a.click();
	a.remove();
	setTimeout(() => URL.revokeObjectURL(url), 60000);
}