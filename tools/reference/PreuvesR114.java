// Audit r114 (08/12/2026) — ce que fait le jeu Java 26.3 lui-même, pour trois règles du correcteur :
//  1. section de chunk dont `block_states` est invalide (indices absents avec une palette multiple, tableau trop court,
//     tableau trop long, indice hors palette) : PalettedContainer du jeu, codec des sections ;
//  2. combat du dragon : valeurs que le jeu donne aux champs absents (Gateways, ExitPortalLocation, NeedsStateScanning) ;
//  3. chaîne NBT hors du plan de base : octets écrits par le jeu (Modified UTF-8).
//   java -cp <classpath 26.3> tools/reference/PreuvesR114.java   (sortie : docs/reference/java-preuves-r114-26.3.txt)
import net.minecraft.nbt.*;
import net.minecraft.core.RegistryAccess;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.data.registries.VanillaRegistries;
import net.minecraft.world.level.chunk.PalettedContainerFactory;
import net.minecraft.world.level.dimension.end.EnderDragonFight;
import net.minecraft.resources.RegistryOps;
import java.io.*;
public class PreuvesR114 {
  static CompoundTag etat(String n) { CompoundTag t = new CompoundTag(); t.putString("Name", n); return t; }
  static CompoundTag section(String[] pal, long[] data) {
    CompoundTag bs = new CompoundTag(); ListTag p = new ListTag(); for (String n : pal) p.add(StringTag.valueOf(n)); // forme 26.3 d'une entrée sans propriété bs.put("palette", p);
    if (data != null) bs.putLongArray("data", data); return bs;
  }
  public static void main(String[] a) throws Exception {
    net.minecraft.SharedConstants.tryDetectVersion(); net.minecraft.server.Bootstrap.bootStrap();
    var codecBlocs = net.minecraft.world.level.chunk.PalettedContainer.codecRW(net.minecraft.world.level.block.state.BlockState.CODEC,
      net.minecraft.world.level.chunk.Strategy.createForBlockStates(net.minecraft.world.level.block.Block.BLOCK_STATE_REGISTRY), net.minecraft.world.level.block.Blocks.AIR.defaultBlockState());
    System.out.println("== 1. sections (block_states) ==");
    // Forme RÉELLE d'une section : écrite par le jeu lui-même (deux blocs), puis altérée.
    var strat = net.minecraft.world.level.chunk.Strategy.createForBlockStates(net.minecraft.world.level.block.Block.BLOCK_STATE_REGISTRY);
    var pc0 = new net.minecraft.world.level.chunk.PalettedContainer<>(net.minecraft.world.level.block.Blocks.AIR.defaultBlockState(), strat);
    pc0.set(0, 0, 0, net.minecraft.world.level.block.Blocks.STONE.defaultBlockState());
    CompoundTag vraie = (CompoundTag) codecBlocs.encodeStart(NbtOps.INSTANCE, pc0).result().get();
    long[] d0 = vraie.getLongArray("data").get();
    System.out.println("section écrite par le jeu : palette " + vraie.get("palette") + ", " + d0.length + " longs, data[0] = " + d0[0]);
    java.util.function.Function<long[], CompoundTag> avec = (d) -> { CompoundTag c = vraie.copy(); c.remove("data"); if (d != null) c.putLongArray("data", d); return c; };
    long[] hors = d0.clone(); hors[1] = 5L; // indice 5 alors que la palette a 2 entrées
    CompoundTag une = vraie.copy(); ListTag p1 = new ListTag(); p1.add(vraie.getListOrEmpty("palette").get(1)); une.put("palette", p1); une.remove("data");
    CompoundTag uneAvec = une.copy(); uneAvec.putLongArray("data", d0);
    Object[][] cas = {
      {"palette de 2 entrées, indices complets (témoin)", avec.apply(d0)},
      {"palette de 1 entrée, sans indices (témoin)", une},
      {"palette de 2 entrées, SANS indices", avec.apply(null)},
      {"palette de 2 entrées, tableau TROP COURT (16 longs)", avec.apply(java.util.Arrays.copyOf(d0, 16))},
      {"palette de 2 entrées, tableau TROP LONG (300 longs)", avec.apply(java.util.Arrays.copyOf(d0, 300))},
      {"palette de 2 entrées, indice HORS palette (5)", avec.apply(hors)},
      {"palette de 1 entrée, AVEC un tableau d'indices", uneAvec},
    };
    for (Object[] c : cas) {
      String res;
      try {
        var r = codecBlocs.parse(NbtOps.INSTANCE, (Tag) c[1]);
        if (r.error().isPresent()) res = "REFUS — " + r.error().get().message();
        else { var pc = r.result().get(); String lu; try { lu = pc.get(0, 0, 0) + " ; " + pc.get(0, 1, 0) + " ; " + pc.get(15, 15, 15); } catch (Throwable e) { lu = "lecture d'un bloc : " + e; } res = "LU — blocs (0,0,0) ; (0,1,0) ; (15,15,15) = " + lu; }
      } catch (Throwable e) { res = "EXCEPTION — " + e; }
      System.out.println(c[0] + " -> " + res);
    }
    System.out.println("== 2. combat du dragon (champs absents) ==");
    for (String s : new String[]{"{}", "{dragon_killed:1b,previously_killed:1b}", "{dragon_killed:1b,previously_killed:1b,gateways:[3,7],exit_portal_location:[I;0,64,0]}", "{DragonKilled:1b,PreviouslyKilled:1b}"}) {
      try {
        CompoundTag in = TagParser.parseCompoundFully(s);
        var r = EnderDragonFight.CODEC.parse(NbtOps.INSTANCE, in);
        if (r.error().isPresent()) { System.out.println(s + " -> REFUS " + r.error().get().message()); continue; }
        var enc = EnderDragonFight.CODEC.encodeStart(NbtOps.INSTANCE, r.result().get());
        System.out.println(s + " -> relu puis réécrit par le jeu : " + enc.result().map(Object::toString).orElse("?"));
      } catch (Throwable e) { System.out.println(s + " -> EXCEPTION " + e); }
    }
    System.out.println("== 3. chaîne NBT hors du plan de base ==");
    for (int cp : new int[]{0x1F600, 0x1F601, 0}) {
      CompoundTag t = new CompoundTag(); t.putString("x", new String(Character.toChars(cp)));
      ByteArrayOutputStream bo = new ByteArrayOutputStream(); NbtIo.write(t, new DataOutputStream(bo));
      StringBuilder h = new StringBuilder(); for (byte b : bo.toByteArray()) h.append(String.format("%02x ", b));
      System.out.println("U+" + Integer.toHexString(cp).toUpperCase() + " -> " + h.toString().trim());
    }
  }
}
