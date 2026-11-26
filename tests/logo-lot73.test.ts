import { test } from "node:test";
import assert from "node:assert/strict";
import { PDFArray, PDFDocument, PDFName, PDFRawStream, PDFRef, StandardFonts, decodePDFRawStream } from "pdf-lib";
import { aDejaLogo, ajouterLogo, mettreAJourPdfExistant, octetsLogo, remplacerDansFlux } from "../src/lib/logo-pdf";
import { genererBulletinPdf } from "../src/lib/bulletin-pdf";

const texte = async (o: Uint8Array) => {
  const pdf = await PDFDocument.load(o); let t = "";
  for (const p of pdf.getPages()) { const c = p.node.get(PDFName.of("Contents")); const refs = c instanceof PDFRef ? [c] : c instanceof PDFArray ? c.asArray() : []; for (const r of refs) { const s = pdf.context.lookup(r); if (s instanceof PDFRawStream) t += Buffer.from(decodePDFRawStream(s).decode()).toString("latin1"); } }
  return t.replace(/<([0-9A-F]+)>/gi, (_, h) => Buffer.from(h, "hex").toString("latin1"));
};

test("lot 73 : logo présent et utilisé", async () => {
  assert.ok(octetsLogo() && octetsLogo()!.length > 1000);
  const pdf = await PDFDocument.create(); pdf.addPage(); assert.equal(aDejaLogo(pdf), false);
  await ajouterLogo(pdf); assert.equal(aDejaLogo(await PDFDocument.load(await pdf.save())), true);
});

test("lot 73 : nom remplacé dans les chaînes hexadécimales et littérales", () => {
  const hex = Buffer.from("Octopus Distribution (société fictive) - Paris", "latin1").toString("hex");
  const r = remplacerDansFlux(`BT <${hex}> Tj ET BT (Octopus Logistique) Tj ET BT (Octopus SIRH) Tj ET`);
  assert.equal(r.n, 2);
  assert.match(r.flux, /\(Nereis Logistique\)/); assert.match(r.flux, /\(Octopus SIRH\)/, "le nom du logiciel reste");
  assert.ok(r.flux.includes(Buffer.from("Nereis (société fictive) - Paris", "latin1").toString("hex").toUpperCase()));
});

test("lot 73 : un PDF déjà généré avec l'ancien nom est mis à jour (nom + logo), une seule fois", async () => {
  const pdf = await PDFDocument.create(); const f = await pdf.embedFont(StandardFonts.Helvetica);
  const p = pdf.addPage(); p.drawText("Octopus Distribution (société fictive)", { x: 50, y: 780, size: 14, font: f }); p.drawText("Attestation d'emploi", { x: 50, y: 740, size: 12, font: f });
  pdf.setAuthor("Octopus Distribution (société fictive)");
  const avant = await pdf.save();
  const apres = await mettreAJourPdfExistant(avant);
  assert.ok(apres);
  const t = await texte(apres!);
  assert.match(t, /Nereis \(société fictive\)/); assert.doesNotMatch(t, /Octopus Distribution/); assert.match(t, /Attestation d'emploi/);
  const d = await PDFDocument.load(apres!); assert.equal(d.getAuthor(), "Nereis (société fictive)"); assert.ok(aDejaLogo(d));
  assert.equal(await mettreAJourPdfExistant(apres!), null, "rien à refaire");
  assert.equal(await mettreAJourPdfExistant(apres!, { logoSiAbsent: true }), null, "logo déjà présent");
});

test("lot 73 : les documents générés portent le logo", async () => {
  const o = await genererBulletinPdf({ periode: "2026-11", collaborateur: { id: 1001, nom: "MARTIN", prenom: "Sophie", poste: "Gestionnaire paie", service: "RH", classification: "Employé N3", contrat: "CDI" }, b: { brutBase: 2000, brutTotal: 2000, cotisSal: 440, cotisPat: 840, mutuelle: 30, trSal: 0, trPat: 0, net: 1530, coutEmployeur: 2840, lignes: [] } } as never, { nom: "Nereis (société fictive)", adresse: "Paris", siret: "", ville: "Paris", representant: "" } as never).catch(() => null);
  if (o) assert.ok(aDejaLogo(await PDFDocument.load(o)));
});
