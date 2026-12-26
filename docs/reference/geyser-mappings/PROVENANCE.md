# Tables GeyserMC (référence neutre des états de bloc et des biomes)

- Source : https://github.com/GeyserMC/mappings, commit `6e7d6c55736f8363535434d02b0391f202e9b399` (2026-11-16), fichiers
  `blocks.nbt` et `biomes.json`, licence MIT (`LICENSE`). Générés par GeyserMC mappings-generator pour Minecraft Java 26.3
  et Bedrock 1.26.60. GeyserMC est une passerelle de jeu en ligne Java ↔ Bedrock, pas un convertisseur de mondes.
- Téléchargés le 05/12/2026 avec l'accord de l'utilisateur, pour fermer le constat A-6 de l'audit exhaustif.
- Validation avant usage (`_work-banc-mutations/valider-geyser.mjs`) :
  - identité de bloc concordante avec la table d'identité de MCCB pour 34 342 états Java sur 34 342 comparables ;
  - identifiants de biome concordants avec les 15 relevés sur le serveur Bedrock officiel 1.26.66.1 (15 sur 15) ;
  - clés d'état : toutes connues du registre Bedrock 1.26.40, sauf 84 états plus récents (`minecraft:corner`, connexions
    du feu), non jugés.
- R120-A1 (17/12/2026) : registre Bedrock passé à 1.26.70 ; la table reste celle de Java 26.3 ↔ Bedrock 1.26.60. Les clés
  recalculées des voisins (`minecraft:corner`, connexions, fil de redstone) restent non jugées (`CLE_B_DERIVEE`).
