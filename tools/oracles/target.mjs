// A world opened for evaluation, with lazily built indexes shared by all families.
import fs from 'node:fs';
import { javaEntity, bedrockEntity, javaBlockEntity, bedrockBlockEntity } from '../lib/facts.mjs';
import { parseNbt, plain, get, snbt } from '../lib/nbt.mjs';
import { DIM_NUM, DIM_NAME } from '../families/block.mjs';

export class TargetView {
  constructor({ edition, world, opens = true, label, run = null, normalize = null }) {
    Object.assign(this, { edition, world: opens ? world : null, opens, label, run, normalize });
    this._entities = null;
  }

  /** Every entity: [{ facts, tag, dim, origin }] (Java: storage + proto-chunk; Bedrock: actors). */
  async entitiesIndex() {
    if (this._entities || !this.world) return this._entities || [];
    const out = [];
    if (this.edition === 'java') {
      // Rule 37 (audit 2026-09-25): a rider is stored INSIDE its vehicle (`Passengers`),
      // not next to it. It is an entity of the world all the same — a skeleton on its
      // skeleton horse, a jockey, a mob in a boat — and is read as one.
      const withRiders = (tag, origin, dim) => {
        out.push({ facts: javaEntity(tag), tag, dim, origin });
        const ps = get(tag, 'Passengers');
        for (const p of ps?.value?.value || []) withRiders({ type: 'compound', value: p }, 'passenger', dim);
      };
      for (const d of this.world.dimensions()) {
        for (const e of await this.world.entities(d.id)) withRiders(e.tag, e.origin, d.id);
      }
      // REPRESENTATION: Java keeps a parrot sitting on a player's shoulder INSIDE the player
      // data (ShoulderEntityLeft/Right); Bedrock keeps it as an actor riding the player. It is
      // read back as an entity at shoulder height (feet + 1.4).
      for (const pf of this.world.playerFiles()) {
        // R115-01 : fichier joueur non décodé — ses perroquets d'épaule sont inconnus (comptés par entitesIllisibles), la notation continue
        let tag; try { tag = await parseNbt(fs.readFileSync(pf.file)); } catch (e) { this._epaulesIllisibles = (this._epaulesIllisibles || 0) + 1; this.world.noterIllisible?.(pf.file, 0, String(e.message || e)); continue; }
        const pos = (plain(get(tag, 'Pos')) || []).map(Number);
        for (const k of ['ShoulderEntityLeft', 'ShoulderEntityRight']) {
          const sh = get(tag, k);
          if (!sh || sh.type !== 'compound' || !sh.value.id) continue;
          const facts = javaEntity(sh);
          facts.pos = [pos[0], pos[1] + 1.4, pos[2]];
          out.push({ facts, tag: sh, dim: plain(get(tag, 'Dimension')) || 'minecraft:overworld', origin: 'player_shoulder' });
        }
      }
    } else {
      // Rule 36 (audit 2026-09-25): ONE actor record may be listed by several chunks'
      // actor lists (`digp`) — R01 has 83 such actors. It is one entity: counted once.
      const seen = new Set();
      for (const a of this.world.allActors()) {
        if (!a.tag) continue;
        if (a.uid && a.storage === 'actorprefix') {
          if (seen.has(a.uid)) continue;
          seen.add(a.uid);
        }
        out.push({ facts: bedrockEntity(a.tag), tag: a.tag, dim: DIM_NAME[a.dim] ?? (a.dim === null ? 'unknown' : `dim${a.dim}`), origin: a.storage, uid: a.uid });
      }
    }
    this._entities = out;
    return out;
  }

  /**
   * Mission 13/12 (F03, N06) — entités présentes que ce lecteur n'a pas décodées, dans une dimension (`null` : toutes) ou un chunk. Rend un
   * NOMBRE d'emplacements illisibles (acteurs Bedrock, chunks d'entités Java), après lecture de l'index. Un acteur illisible sans chunk
   * connu compte pour toute dimension.
   */
  async entitesIllisibles(dim = null, chunk = null) {
    if (!this.world) return 0; await this.entitiesIndex();
    if (this.edition === 'bedrock') {
      const s = this.world.chunksActeursIllisibles; if (!s?.size) return 0; const n = dim === null ? null : DIM_NUM[dim];
      return [...s].filter((k) => k === '?' || dim === null || (n === undefined ? !/^[012],/.test(k) && (!chunk || k.endsWith(`,${chunk.join(',')}`)) : k.startsWith(`${n},`) && (!chunk || k === `${n},${chunk.join(',')}`))).length;
    }
    let n = chunk ? 0 : this._epaulesIllisibles || 0;
    for (const d of this.world.dimensions()) { if (dim !== null && d.id !== dim) continue; for (const kind of ['entities', 'region']) n += (this.world.chunksIllisibles?.(d.id, kind) || []).filter((c) => !chunk || (c.cx === chunk[0] && c.cz === chunk[1])).length; }
    return n;
  }

  async blockEntityAt(dim, pos) {
    if (!this.world) return null;
    if (this.edition === 'java') {
      let t = await this.world.blockEntityAt(dim, ...pos);
      if (t && plain(get(t, 'id')) === 'minecraft:brushable_block') { const h = await this.world.directionBrossage?.(dim, ...pos); if (h !== undefined) t = { ...t, value: { ...t.value, hit_direction: { type: 'byte', value: h } } }; } // (R128-73)
      // Mission 13/12 (F06, H09) : chunk présent mais non décodé — inconnu, jamais « aucun bloc-entité »
      if (!t && this.world.chunkIllisible?.(dim, Math.floor(pos[0] / 16), Math.floor(pos[2] / 16))) return { illisible: true, facts: { id: null, data: {}, sem: {}, items: [] } };
      return t ? { tag: t, facts: javaBlockEntity(t) } : null;
    }
    const d = DIM_NUM[dim];
    if (d === undefined) return null;
    const t = this.world.blockEntityAt(d, ...pos);
    if (!t) return this.world.blockEntities?.(d, Math.floor(pos[0] / 16), Math.floor(pos[2] / 16))?.illisible ? { illisible: true, facts: { id: null, data: {}, sem: {}, items: [] } } : null;
    // Rapport F/G (G08) : enregistrements en double à cette position, de contenus différents — celui que garde Bedrock n'est pas mesuré.
    const l = this.world.blockEntities?.(d, Math.floor(pos[0] / 16), Math.floor(pos[2] / 16))?.doublons?.get(pos.join(','));
    const variantes = l ? [...new Map(l.map((x) => [snbt(x), x])).values()] : null;
    return { tag: t, facts: bedrockBlockEntity(t), ...(variantes && variantes.length > 1 ? { variantes: variantes.map((x) => ({ tag: x, facts: bedrockBlockEntity(x) })) } : {}) };
  }
}
