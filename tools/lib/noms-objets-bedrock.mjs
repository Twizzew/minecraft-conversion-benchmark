// R127-17 (soupçon de l'audit du 22/12/2026, tranché par le jeu) — noms d'objets que Bedrock lit encore : sans préfixe, ou ancien nom.
// Mesuré sur le serveur officiel 1.26.70.3 (modèle de structure portant un objet au sol, relu par le jeu ; témoins `diamond`, `nether_star`, nom
// inventé qui disparaît) : docs/reference/bedrock-noms-objets-lus-1.26.70-r127.txt. Un nom refusé par le jeu (faute de frappe) reste une perte.
// R128-70 (audit n° 10) : les 1 753 formes (nom, valeur) écrites par WorldSwitch, UMT et Chunker, rangées dans des tonneaux et relues par le même serveur :
// docs/reference/bedrock-noms-objets-lus-1.26.70-r128.txt. Seuls ces noms changent ; tout autre nom inconnu disparaît.
const ANCIENS = { 'minecraft:netherstar': 'minecraft:nether_star', 'minecraft:chain': 'minecraft:iron_chain', 'minecraft:map': 'minecraft:filled_map', 'minecraft:melon': 'minecraft:melon_slice', 'minecraft:nametag': 'minecraft:name_tag' };
const PAR_VALEUR = {
  'minecraft:skull': ['skeleton_skull', 'wither_skeleton_skull', 'zombie_head', 'player_head', 'creeper_head', 'dragon_head', 'piglin_head'],
  'minecraft:banner_pattern': ['creeper', 'skull', 'flower', 'mojang', 'field_masoned', 'bordure_indented', 'piglin', 'globe'].map((m) => `${m}_banner_pattern`),
};
export function nomObjetLu(nom, valeur = 0) {
  if (!nom || typeof nom !== 'string') return nom;
  const n = nom.includes(':') ? nom : `minecraft:${nom}`;
  if (PAR_VALEUR[n]) return `minecraft:${PAR_VALEUR[n][Number(valeur ?? 0)] ?? PAR_VALEUR[n][0]}`; // valeur hors liste : la première (mesuré)
  return ANCIENS[n] ?? n;
}
/** La pile telle que le jeu la lit (NBT typé) : même objet si le nom est déjà le nom courant. */
export function pileLue(tag) {
  const v = tag?.value, nom = v?.Name?.value; if (typeof nom !== 'string' || !nom) return tag;
  // boussole magnétisée : objet à part en Bedrock (`lodestone_compass` + `trackingHandle`), boussole à composant en Java — même objet ; son lien est jugé à part
  const lie = nom.replace(/^minecraft:/, '') === 'lodestone_compass' && v.tag?.value?.trackingHandle !== undefined;
  const lu = lie ? 'minecraft:compass' : nomObjetLu(nom, v.Damage?.value); if (lu === nom) return tag;
  return { ...tag, value: { ...v, Name: { ...v.Name, value: lu }, ...(PAR_VALEUR[`minecraft:${nom.replace(/^minecraft:/, '')}`] && v.Damage ? { Damage: { ...v.Damage, value: 0 } } : {}) } };
}
