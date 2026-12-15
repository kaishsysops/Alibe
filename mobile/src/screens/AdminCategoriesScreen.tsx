import React, { useCallback, useEffect, useMemo, useState } from "react";
import { View, ScrollView, RefreshControl, ActivityIndicator } from "react-native";
import { Text, TextInput } from "../i18n/Text";
import { useNavigation, useRoute } from "@react-navigation/native";
import { ChevronRight, ChevronUp, ChevronDown, Plus, Eye, EyeOff, Pencil, Trash2, FolderTree, Search, X, Layers, Package } from "lucide-react-native";
import { api, AdminCategory, errorMessage } from "../api/client";
import { buildCategoryTree } from "../utils/categoryTree";
import { categoryLook } from "../theme/categoryIcons";
import { useToast } from "../components/Toast";
import { useAppAlert } from "../components/AppAlertProvider";
import { useSingleFlight } from "../hooks/useSingleFlight";
import { Sheet } from "../components/Sheet";
import ScreenHeader from "../components/ScreenHeader";
import WebNavBar from "../components/WebNavBar";
import { RowSkeleton } from "../components/Skeleton";
import Tap from "../components/Tap";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { spacing, radius, fontSize, fontWeight, cardShadow, contentWidth, controlHeight, fonts } from "../theme/theme";
import { useResponsive } from "../hooks/useResponsive";
import StaffOnly from "../components/StaffOnly";
import { useConsoleColumn, useConsolePage } from "../console/layout";
import { rtlFlip } from "../utils/rtl";

type Editing = { mode: "add"; parentId: string | null } | { mode: "edit"; category: AdminCategory };

// Staff only: the category tree, one level at a time. Add subcategories at any
// depth, rename, set search words, hide, reorder, delete. Changes show in the
// app within a minute.
function AdminCategoriesScreenInner() {
  const consolePage = useConsolePage();
  const consoleColumn = useConsoleColumn();
  const styles = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const showAlert = useAppAlert();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const parentSlug: string | undefined = route.params?.slug;
  const { isDesktopWeb, gutter } = useResponsive();
  const [rows, setRows] = useState<AdminCategory[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [name, setName] = useState("");
  const [keywords, setKeywords] = useState("");
  const [filter, setFilter] = useState("");

  const load = useCallback(async () => {
    try {
      setRows(await api.adminCategories());
    } catch (e) {
      setRows((r) => r ?? []);
      toast.error(errorMessage(e));
    } finally {
      setRefreshing(false);
    }
  }, [toast]);
  useEffect(() => {
    load();
  }, [load]);
  // Coming back from a deeper level picks up what changed there.
  useEffect(() => navigation.addListener("focus", load), [navigation, load]);

  const tree = useMemo(() => buildCategoryTree(rows ?? []), [rows]);
  const parent = parentSlug ? (tree.bySlug.get(parentSlug) as AdminCategory | undefined) : undefined;
  const level = tree.childrenOf(parentSlug) as AdminCategory[];

  const openEditor = (e: Editing) => {
    setEditing(e);
    setName(e.mode === "edit" ? e.category.name : "");
    setKeywords(e.mode === "edit" ? (e.category.keywords ?? []).join(", ") : "");
  };

  const [save, saving] = useSingleFlight(async () => {
    if (!editing || name.trim().length < 2) return;
    const words = keywords
      .split(",")
      .map((w) => w.trim().toLowerCase())
      .filter((w) => w.length > 1);
    try {
      if (editing.mode === "add") {
        const created = await api.addCategory(name.trim(), editing.parentId);
        if (words.length) await api.updateCategory(created.id, { keywords: words });
        toast.success(`Added ${created.name}.`);
      } else {
        await api.updateCategory(editing.category.id, { name: name.trim(), keywords: words });
        toast.success("Saved.");
      }
      setEditing(null);
      load();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  });

  // Optimistic: the row moves at once; a failure puts it back.
  const move = async (c: AdminCategory, direction: "up" | "down") => {
    const before = rows;
    const siblings = level.map((s) => s.id);
    const i = siblings.indexOf(c.id);
    const j = direction === "up" ? i - 1 : i + 1;
    if (j < 0 || j >= siblings.length) return;
    [siblings[i], siblings[j]] = [siblings[j], siblings[i]];
    setRows((r) => r && r.map((x) => (siblings.includes(x.id) ? { ...x, sortOrder: siblings.indexOf(x.id) } : x)));
    try {
      await api.moveCategory(c.id, direction);
    } catch (e) {
      setRows(before);
      toast.error(errorMessage(e));
    }
  };

  const toggleHidden = async (c: AdminCategory) => {
    const before = rows;
    setRows((r) => r && r.map((x) => (x.id === c.id ? { ...x, hidden: !c.hidden } : x)));
    try {
      await api.updateCategory(c.id, { hidden: !c.hidden });
      toast.success(c.hidden ? `${c.name} is back in the app.` : `${c.name} is hidden. Its listings stay up.`);
    } catch (e) {
      setRows(before);
      toast.error(errorMessage(e));
    }
  };

  const remove = (c: AdminCategory) =>
    showAlert({
      title: `Delete ${c.name}?`,
      message: parent ? `Anything listed in it moves up to ${parent.name}.` : "Only possible while it has no listings.",
      kind: "warning",
      buttons: [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            try {
              const res = await api.deleteCategory(c.id);
              toast.success(res.movedTo ? `Deleted. Its items are now in ${res.movedTo}.` : "Deleted.");
              load();
            } catch (e) {
              toast.error(errorMessage(e));
            }
          },
        },
      ],
    });

  // Everything listed in a category and below it.
  const totalOf = (slug: string): number => {
    const c = tree.bySlug.get(slug) as AdminCategory | undefined;
    return (c?.ownCount ?? 0) + tree.childrenOf(slug).reduce((t, k) => t + totalOf(k.slug), 0);
  };
  const trail = parent ? tree.pathOf(parent.slug) : [];
  const q = filter.trim().toLowerCase();
  const matches = q
    ? ((rows ?? []).filter((c) => c.name.toLowerCase().includes(q) || (c.keywords ?? []).some((k) => k.includes(q))) as AdminCategory[]).slice(0, 40)
    : null;
  const shown = matches ?? level;
  const hiddenHere = level.filter((c) => c.hidden).length;
  const listedHere = level.reduce((t, c) => t + totalOf(c.slug), 0);
  const open = (c: AdminCategory) => (setFilter(""), navigation.push(route.name, { slug: c.slug }));

  return (
    <View style={styles.container}>
      {isDesktopWeb ? <WebNavBar active="profile" /> : <ScreenHeader title={parent?.name ?? "Categories"} />}
      {!rows ? (
        <View style={[{ padding: gutter }, consoleColumn]}>
          <RowSkeleton count={8} />
        </View>
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.list, { paddingHorizontal: gutter }, consolePage]} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => (setRefreshing(true), load())} tintColor={colors.primary} />}>
          {/* Where you are, and the add button */}
          <View style={styles.head}>
            <View style={{ flex: 1, minWidth: 220, gap: 4 }}>
              {(!!parent || !consoleColumn) && (
              <View style={styles.trail}>
                <Tap onPress={() => (parent ? navigation.navigate(route.name, { slug: undefined }) : null)} scaleTo={0.96} disabled={!parent}>
                  <Text style={[styles.crumb, !parent && styles.crumbOn]}>All categories</Text>
                </Tap>
                {trail.map((c, i) => (
                  <React.Fragment key={c.id}>
                    <ChevronRight size={14} color={colors.textMuted} style={rtlFlip} />
                    <Tap onPress={() => navigation.navigate(route.name, { slug: c.slug })} scaleTo={0.96} disabled={i === trail.length - 1}>
                      <Text style={[styles.crumb, i === trail.length - 1 && styles.crumbOn]}>{c.name}</Text>
                    </Tap>
                  </React.Fragment>
                ))}
              </View>
              )}
              {/* The console already shows "Categories" at the top level. */}
              {(!!parent || !consoleColumn) && <Text style={styles.title}>{parent?.name ?? "Categories"}</Text>}
            </View>
            <Tap style={styles.add} onPress={() => openEditor({ mode: "add", parentId: parent?.id ?? null })} scaleTo={0.97}>
              <Plus size={17} color="#fff" strokeWidth={2.6} />
              <Text style={styles.addText}>{parent ? "Add subcategory" : "Add category"}</Text>
            </Tap>
          </View>

          {/* Numbers for this level */}
          <View style={styles.stats}>
            {[
              { Icon: Layers, label: parent ? "Subcategories" : "Top categories", v: level.length },
              { Icon: Package, label: "Listings inside", v: listedHere },
              { Icon: EyeOff, label: "Hidden", v: hiddenHere },
              { Icon: FolderTree, label: "In the whole tree", v: rows.length },
            ].map(({ Icon, label, v }) => (
              <View key={label} style={styles.stat}>
                <Icon size={16} color={colors.primaryText} />
                <View>
                  <Text style={styles.statNum}>{v.toLocaleString("en-US")}</Text>
                  <Text style={styles.statLabel}>{label}</Text>
                </View>
              </View>
            ))}
          </View>

          {/* Find any category, at any depth */}
          <View style={styles.searchBox}>
            <Search size={16} color={colors.textMuted} />
            <TextInput style={styles.searchInput} value={filter} onChangeText={setFilter} placeholder="Find a category or search word" placeholderTextColor={colors.textMuted} accessibilityLabel="Find a category" />
            {!!filter && (
              <Tap onPress={() => setFilter("")} hitSlop={10} scaleTo={0.9} accessibilityLabel="Clear">
                <X size={16} color={colors.textMuted} />
              </Tap>
            )}
          </View>
          <Text style={styles.help}>{matches ? `${matches.length} found across the tree.` : "Shown in this order everywhere in the app. Open a row to manage what's inside it."}</Text>

          {shown.length === 0 ? (
            <View style={styles.empty}>
              <FolderTree size={28} color={colors.textMuted} />
              <Text style={styles.meta}>{matches ? "Nothing matches." : "No subcategories yet. Add the first one above."}</Text>
            </View>
          ) : (
            <View style={styles.table}>
              {shown.map((c, i) => {
                const { Icon, color } = categoryLook(c, tree);
                const kids = tree.childrenOf(c.slug).length;
                const total = totalOf(c.slug);
                const path = matches ? tree.pathOf(c.slug).slice(0, -1).map((p) => p.name).join(" › ") : "";
                return (
                  <View key={c.id} style={[styles.item, i > 0 && styles.itemBorder]}>
                    <Tap style={styles.itemMain} onPress={() => open(c)} scaleTo={0.99} accessibilityLabel={`Open ${c.name}`}>
                      {!matches && <Text style={styles.order}>{i + 1}</Text>}
                      <View style={[styles.icon, { backgroundColor: color + "1F" }, c.hidden && { opacity: 0.5 }]}>
                        <Icon size={18} color={color} strokeWidth={2.2} />
                      </View>
                      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                        <View style={styles.nameRow}>
                          <Text style={[styles.name, c.hidden && { color: colors.textMuted }]} numberOfLines={1}>
                            {c.name}
                          </Text>
                          {c.hidden && (
                            <View style={[styles.pill, { backgroundColor: `${colors.textMuted}1A` }]}>
                              <Text style={[styles.pillText, { color: colors.textMuted }]}>Hidden</Text>
                            </View>
                          )}
                        </View>
                        {!!path && <Text style={styles.meta} numberOfLines={1}>in {path}</Text>}
                        <View style={styles.tags}>
                          <Text style={styles.metaStrong}>{total.toLocaleString("en-US")} listings</Text>
                          {kids > 0 && <Text style={styles.meta}>· {kids} sub</Text>}
                          {(c.keywords ?? []).slice(0, 3).map((k) => (
                            <View key={k} style={styles.kw}>
                              <Text style={styles.kwText}>{k}</Text>
                            </View>
                          ))}
                          {(c.keywords?.length ?? 0) > 3 && <Text style={styles.meta}>+{c.keywords!.length - 3}</Text>}
                        </View>
                      </View>
                    </Tap>
                    <View style={styles.actions}>
                      {!matches && <IconAction icon={ChevronUp} label="Move up" disabled={i === 0} onPress={() => move(c, "up")} />}
                      {!matches && <IconAction icon={ChevronDown} label="Move down" disabled={i === shown.length - 1} onPress={() => move(c, "down")} />}
                      <IconAction icon={Pencil} label="Edit" onPress={() => openEditor({ mode: "edit", category: c })} />
                      <IconAction icon={c.hidden ? Eye : EyeOff} label={c.hidden ? "Show" : "Hide"} onPress={() => toggleHidden(c)} />
                      <IconAction icon={Trash2} label={kids ? "Delete (empty it first)" : "Delete"} danger disabled={kids > 0} onPress={() => remove(c)} />
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </ScrollView>
      )}

      <Sheet visible={!!editing} onClose={() => setEditing(null)} title={editing?.mode === "edit" ? `Edit ${editing.category.name}` : parent ? `New subcategory in ${parent.name}` : "New top category"}>
        <View style={{ paddingHorizontal: spacing.lg, gap: spacing.xs }}>
          <Text style={styles.label}>Name</Text>
          <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="e.g. Gaming laptops" placeholderTextColor={colors.textMuted} maxLength={60} autoFocus accessibilityLabel="Category name" />
          <Text style={[styles.label, { marginTop: spacing.sm }]}>Search words</Text>
          <Text style={styles.meta}>Other words people use for it, separated by commas. Search and auto-categorising use them.</Text>
          <TextInput
            style={[styles.input, { height: 88, paddingTop: spacing.sm, textAlignVertical: "top" }]}
            value={keywords}
            onChangeText={setKeywords}
            placeholder="e.g. gaming laptop, rog, legion"
            placeholderTextColor={colors.textMuted}
            multiline
            autoCapitalize="none"
            accessibilityLabel="Search words"
          />
          <Tap style={[styles.save, (name.trim().length < 2 || saving) && { opacity: 0.45 }]} onPress={() => save()} disabled={name.trim().length < 2 || saving} scaleTo={0.97}>
            {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveText}>{editing?.mode === "edit" ? "Save" : "Add category"}</Text>}
          </Tap>
        </View>
      </Sheet>
    </View>
  );
}

function IconAction({ icon: Icon, label, onPress, disabled, danger }: { icon: React.ComponentType<{ size: number; color: string }>; label: string; onPress: () => void; disabled?: boolean; danger?: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Tap style={[styles.iconBtn, danger && { backgroundColor: `${colors.danger}10` }, disabled && { opacity: 0.3 }]} onPress={onPress} disabled={disabled} scaleTo={0.9} accessibilityLabel={label}>
      <Icon size={16} color={danger ? colors.danger : colors.text} />
    </Tap>
  );
}

const useStyles = makeStyles((colors) => ({
  container: { flex: 1, backgroundColor: colors.background },
  list: { paddingVertical: spacing.md, gap: spacing.md, width: "100%", maxWidth: contentWidth.list, alignSelf: "center", paddingBottom: spacing.xl },
  head: { flexDirection: "row", flexWrap: "wrap", alignItems: "flex-end", gap: spacing.md },
  trail: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 4 },
  crumb: { fontSize: fontSize.sm, color: colors.primaryText, fontWeight: fontWeight.semibold },
  crumbOn: { color: colors.textMuted },
  title: { fontFamily: fonts.display, fontSize: fontSize.xxl, fontWeight: fontWeight.extrabold, color: colors.text, letterSpacing: -0.5 },
  add: { flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center", height: controlHeight.secondary, paddingHorizontal: spacing.lg, borderRadius: radius.pill, backgroundColor: colors.primaryFill, ...cardShadow },
  addText: { color: "#fff", fontWeight: fontWeight.bold, fontSize: fontSize.base },
  stats: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  stat: { flexGrow: 1, flexBasis: 150, flexDirection: "row", alignItems: "center", gap: spacing.sm + 2, padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.card, ...cardShadow },
  statNum: { fontFamily: fonts.display, fontSize: fontSize.lg, fontWeight: fontWeight.extrabold, color: colors.text },
  statLabel: { fontSize: fontSize.caption, color: colors.textMuted },
  searchBox: { flexDirection: "row", alignItems: "center", gap: spacing.sm, height: controlHeight.input, paddingHorizontal: spacing.md, borderRadius: radius.pill, backgroundColor: colors.card, borderWidth: 1.5, borderColor: colors.border },
  searchInput: { flex: 1, fontSize: fontSize.base, color: colors.text, height: "100%" },
  help: { fontSize: fontSize.sm, color: colors.textMuted, marginTop: -4 },
  empty: { alignItems: "center", gap: spacing.sm, padding: spacing.xl, borderRadius: radius.lg, backgroundColor: colors.card },
  table: { backgroundColor: colors.card, borderRadius: radius.lg, overflow: "hidden", ...cardShadow },
  item: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing.sm, paddingVertical: spacing.sm + 4, paddingHorizontal: spacing.md },
  itemBorder: { borderTopWidth: 1, borderTopColor: colors.border },
  itemMain: { flexGrow: 1, flexBasis: 260, flexDirection: "row", alignItems: "center", gap: spacing.sm + 4, minWidth: 0 },
  order: { width: 20, textAlign: "center", fontSize: fontSize.caption, fontWeight: fontWeight.bold, color: colors.textMuted },
  icon: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  nameRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  name: { flexShrink: 1, fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.text },
  pill: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.pill },
  pillText: { fontSize: fontSize.micro, fontWeight: fontWeight.bold },
  tags: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 },
  kw: { paddingHorizontal: 7, paddingVertical: 1, borderRadius: radius.sm, backgroundColor: colors.background },
  kwText: { fontSize: fontSize.micro, color: colors.textMuted, fontWeight: fontWeight.semibold },
  meta: { fontSize: fontSize.caption, color: colors.textMuted },
  metaStrong: { fontSize: fontSize.caption, color: colors.text, fontWeight: fontWeight.semibold },
  actions: { flexDirection: "row", gap: 6, marginLeft: "auto" },
  iconBtn: { width: 34, height: 34, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: colors.background },
  label: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.text },
  input: { height: controlHeight.input, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.border, paddingHorizontal: spacing.md, fontSize: fontSize.md, color: colors.text, backgroundColor: colors.background },
  save: { height: controlHeight.primary, borderRadius: radius.pill, backgroundColor: colors.primaryFill, alignItems: "center", justifyContent: "center", marginTop: spacing.md },
  saveText: { color: "#fff", fontWeight: fontWeight.bold, fontSize: fontSize.md },
}));

export default function AdminCategoriesScreen() {
  return (
    <StaffOnly title="Categories">
      <AdminCategoriesScreenInner />
    </StaffOnly>
  );
}
