// Rapport F01–F22 / G01–G23 (13/12/2026) — ce que fait le jeu Java 26.3 lui-même, pour quatre règles du correcteur :
//  1. carte : image absente, trop courte, vierge ; drapeaux absents (MapItemSavedData.CODEC) ;
//  2. combat du dragon : liste `gateways` vide, absente, partielle (EnderDragonFight.CODEC) ;
//  3. tableau des scores : deux scores contradictoires pour le même couple objectif / porteur (ServerScoreboard) ;
//  4. blocs-entités : deux enregistrements à la même position (file des blocs-entités en attente d'un chunk).
//   java -cp <classpath 26.3> tools/reference/PreuvesFG.java   (sortie : docs/reference/java-preuves-fg-26.3.txt)
import net.minecraft.nbt.*;
import java.lang.reflect.*;
import java.util.*;
public class PreuvesFG {
  static CompoundTag carte(Integer n, int valeur, String extra) throws Exception {
    CompoundTag t = TagParser.parseCompoundFully("{dimension:\"minecraft:overworld\",xCenter:0,zCenter:0,scale:0b" + extra + "}");
    if (n != null) { byte[] c = new byte[n]; Arrays.fill(c, (byte) valeur); t.putByteArray("colors", c); }
    return t;
  }
  public static void main(String[] a) throws Exception {
    net.minecraft.SharedConstants.tryDetectVersion(); net.minecraft.server.Bootstrap.bootStrap();
    System.out.println("== 1. cartes ==");
    Object[][] cas = { {"16384 octets colorés (témoin)", carte(16384, 34, "")}, {"16384 octets vierges", carte(16384, 0, "")}, {"SANS colors", carte(null, 0, "")}, {"colors de 100 octets", carte(100, 34, "")}, {"colors de 20000 octets", carte(20000, 34, "")}, {"locked:1b", carte(16384, 34, ",locked:1b,trackingPosition:0b,unlimitedTracking:1b")} };
    for (Object[] c : cas) {
      var r = net.minecraft.world.level.saveddata.maps.MapItemSavedData.CODEC.parse(NbtOps.INSTANCE, (Tag) c[1]);
      if (r.error().isPresent()) { System.out.println(c[0] + " -> REFUS " + r.error().get().message()); continue; }
      var m = r.result().get(); int col = 0; for (byte b : m.colors) if (b != 0) col++;
      Field tp = m.getClass().getDeclaredField("trackingPosition"), ut = m.getClass().getDeclaredField("unlimitedTracking"); tp.setAccessible(true); ut.setAccessible(true);
      System.out.println(c[0] + " -> LU : " + m.colors.length + " octets dont " + col + " colorés ; locked=" + m.locked + " trackingPosition=" + tp.get(m) + " unlimitedTracking=" + ut.get(m));
    }
    System.out.println("== 2. combat du dragon (gateways) ==");
    for (String s : new String[]{"{}", "{gateways:[]}", "{gateways:[3,7]}", "{gateways:[I;3,7]}", "{gateways:[I;]}"}) {
      var r = net.minecraft.world.level.dimension.end.EnderDragonFight.CODEC.parse(NbtOps.INSTANCE, TagParser.parseCompoundFully(s));
      if (r.error().isPresent()) { System.out.println(s + " -> REFUS " + r.error().get().message()); continue; }
      var f = r.result().get(); StringBuilder o = new StringBuilder();
      for (Field x : f.getClass().getDeclaredFields()) if (x.getName().toLowerCase().contains("gateway") && !Modifier.isStatic(x.getModifiers())) { x.setAccessible(true); o.append(x.getName()).append(" = ").append(x.get(f)).append(" ; "); }
      System.out.println(s + " -> en mémoire : " + o + "réécrit : " + net.minecraft.world.level.dimension.end.EnderDragonFight.CODEC.encodeStart(NbtOps.INSTANCE, f).result().map(Object::toString).orElse("?"));
    }
    for (Method m : net.minecraft.world.level.dimension.end.EnderDragonFight.class.getDeclaredMethods()) if (m.getName().toLowerCase().contains("gateway") || m.getName().equals("init")) System.out.println("méthode : " + m);
    System.out.println("== 3. scores en double ==");
    CompoundTag sb = TagParser.parseCompoundFully("{Objectives:[{Name:\"o\",CriteriaName:\"dummy\",DisplayName:\"o\",RenderType:\"integer\"}],PlayerScores:[{Name:\"Alice\",Objective:\"o\",Score:7},{Name:\"Alice\",Objective:\"o\",Score:999}]}");
    var p = net.minecraft.world.scores.ScoreboardSaveData.Packed.CODEC.parse(NbtOps.INSTANCE, sb).getOrThrow();
    var board = new net.minecraft.world.scores.Scoreboard();
    for (Object o : p.objectives()) { Method l = null; for (Method m : net.minecraft.world.scores.Scoreboard.class.getDeclaredMethods()) if (m.getParameterCount() == 1 && m.getParameterTypes()[0].isInstance(o) && m.getName().toLowerCase().contains("load")) l = m; l.setAccessible(true); l.invoke(board, o); }
    for (Object o : p.scores()) { Method l = null; for (Method m : net.minecraft.world.scores.Scoreboard.class.getDeclaredMethods()) if (m.getParameterCount() == 1 && m.getParameterTypes()[0].isInstance(o) && m.getName().toLowerCase().contains("load")) l = m; l.setAccessible(true); l.invoke(board, o); }
    for (var h : board.getTrackedPlayers()) for (var e : board.listPlayerScores(h).object2IntEntrySet()) System.out.println("Alice 7 puis 999 -> le jeu garde : " + h.getScoreboardName() + " " + e.getKey().getName() + " = " + e.getIntValue());
    System.out.println("== 4. blocs-entités en double ==");
    var pos = new net.minecraft.world.level.ChunkPos(0, 0);
    for (Method m : net.minecraft.world.level.chunk.ChunkAccess.class.getDeclaredMethods()) if (m.getName().contains("BlockEntity")) System.out.println("ChunkAccess : " + m);
    Field pf = net.minecraft.world.level.chunk.ChunkAccess.class.getDeclaredField("pendingBlockEntities"); System.out.println("ChunkAccess.pendingBlockEntities : " + pf.getGenericType());
    Field bf = net.minecraft.world.level.chunk.ChunkAccess.class.getDeclaredField("blockEntities"); System.out.println("ChunkAccess.blockEntities : " + bf.getGenericType());
  }
}
