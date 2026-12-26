// Rapport F01–G23 (G16) — valeur NEUVE que le jeu Java 26.3 donne à trois données sauvegardées quand leur fichier n'existe pas : marchand
// ambulant, séquences aléatoires, bordure du monde. Lecture seule du code du jeu (constructeur puis codec) ; aucun monde n'est ouvert.
//   java -cp <classpath 26.3> tools/reference/DefautsDonneesSauvegardees.java
import net.minecraft.nbt.NbtOps;
import java.lang.reflect.*;
public class DefautsDonneesSauvegardees {
  public static void main(String[] a) throws Exception {
    net.minecraft.SharedConstants.tryDetectVersion(); net.minecraft.server.Bootstrap.bootStrap();
    for (String n : a) {
      Class<?> c; try { c = Class.forName(n); } catch (ClassNotFoundException e) { System.out.println(n + " : classe absente"); continue; }
      boolean vu = false;
      for (Field f : c.getDeclaredFields()) {
        if (!Modifier.isStatic(f.getModifiers()) || !f.getType().getSimpleName().equals("SavedDataType")) continue;
        f.setAccessible(true); Object t = f.get(null); Object id = null, cons = null, codec = null; vu = true;
        for (Method m : t.getClass().getDeclaredMethods()) { if (m.getParameterCount() != 0) continue; m.setAccessible(true); if (m.getName().equals("id")) id = m.invoke(t); if (m.getReturnType() == java.util.function.Supplier.class) cons = m.invoke(t); if (m.getReturnType() == com.mojang.serialization.Codec.class) codec = m.invoke(t); }
        @SuppressWarnings("unchecked") var r = ((com.mojang.serialization.Codec<Object>) codec).encodeStart(NbtOps.INSTANCE, ((java.util.function.Supplier<?>) cons).get());
        System.out.println(id + " -> " + r.result().map(Object::toString).orElseGet(() -> "ERREUR " + r.error().get().message()));
      }
      if (!vu) System.out.println(n + " : aucun SavedDataType statique");
    }
  }
}
