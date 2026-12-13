import React, { useCallback, useState } from "react";
import { FlatList, View, Platform, useWindowDimensions, ActivityIndicator, LayoutChangeEvent } from "react-native";
import { Listing } from "../api/client";
import ListingCard from "./ListingCard";
import { GridSkeleton } from "./Skeleton";
import { spacing, tabBarClearance } from "../theme/theme";
import { FadeIn } from "./Motion";

const CARD_MIN_WIDTH = 168;
const GRID_GAP = spacing.md;
const MAX_COLUMNS = 6;
// window.innerWidth on web doesn't shrink for a vertical scrollbar, but the
// actual content box does — without this, an exact-fit flex-wrap row can
// silently lose its scrollbar's worth of width and wrap to one column.
const WEB_SCROLLBAR_BUFFER = Platform.OS === "web" ? 18 : 0;

// Wide web screens get fewer, bigger cards: photos are what people shop by.
const CARD_MIN_WIDTH_WIDE = 230;

// `measured` widths come from onLayout and are exact, so they skip the buffer.
export function computeGrid(width: number, horizontalPadding = spacing.md, measured = false) {
  const usable = width - horizontalPadding * 2 - (measured ? 0 : WEB_SCROLLBAR_BUFFER);
  const minWidth = Platform.OS === "web" && usable >= 700 ? CARD_MIN_WIDTH_WIDE : CARD_MIN_WIDTH;
  const numColumns = Math.min(MAX_COLUMNS, Math.max(2, Math.floor((usable + GRID_GAP) / (minWidth + GRID_GAP))));
  const cardWidth = Math.floor((usable - GRID_GAP * (numColumns - 1)) / numColumns);
  return { numColumns, cardWidth, usable };
}

// The grid's real width once laid out. Until then, the passed-in estimate.
// Guessing a scrollbar left an empty strip down the right edge on phones.
function useMeasuredWidth() {
  const [measured, setMeasured] = useState<number | null>(null);
  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const w = Math.floor(e.nativeEvent.layout.width);
    setMeasured((prev) => (prev === w ? prev : w));
  }, []);
  return { measured, onLayout };
}

export default function ProductGrid({
  data,
  onPressItem,
  loading,
  ListHeaderComponent,
  ListFooterComponent,
  ListEmptyComponent,
  refreshControl,
  containerWidth,
  horizontalPadding = spacing.md,
  bottomPadding = tabBarClearance,
  renderCard,
  onEndReached,
  loadingMore,
}: {
  data: Listing[];
  onPressItem: (l: Listing) => void;
  loading?: boolean;
  ListHeaderComponent?: React.JSX.Element | null;
  // Shown under the last row (once more pages are loaded).
  ListFooterComponent?: React.JSX.Element | null;
  ListEmptyComponent?: React.ReactElement;
  refreshControl?: React.ReactElement;
  containerWidth?: number;
  horizontalPadding?: number;
  bottomPadding?: number;
  renderCard?: (l: Listing, width: number) => React.ReactElement;
  // Paged lists: called near the bottom to fetch the next page.
  onEndReached?: () => void;
  loadingMore?: boolean;
}) {
  const { width: windowWidth } = useWindowDimensions();
  const { measured, onLayout } = useMeasuredWidth();
  const { numColumns, cardWidth } = computeGrid(measured ?? containerWidth ?? windowWidth, horizontalPadding, measured != null);

  return (
    <FlatList showsHorizontalScrollIndicator={false}
      key={numColumns}
      onLayout={onLayout}
      // A desktop-style scrollbar would eat into the column width math.
      showsVerticalScrollIndicator={false}
      data={loading ? [] : data}
      keyExtractor={(l) => l.id}
      numColumns={numColumns}
      columnWrapperStyle={{ paddingHorizontal: horizontalPadding, gap: GRID_GAP }}
      contentContainerStyle={{ paddingTop: spacing.sm, paddingBottom: bottomPadding, flexGrow: 1 }}
      ListHeaderComponent={ListHeaderComponent ?? undefined}
      ListEmptyComponent={
        loading ? (
          <View style={{ paddingHorizontal: horizontalPadding }}>
            <GridSkeleton columns={numColumns} cardWidth={cardWidth} rows={3} gap={GRID_GAP} />
          </View>
        ) : (
          ListEmptyComponent
        )
      }
      refreshControl={refreshControl}
      onEndReached={onEndReached}
      onEndReachedThreshold={0.6}
      ListFooterComponent={loadingMore ? <ActivityIndicator style={{ marginVertical: spacing.lg }} /> : ListFooterComponent ?? undefined}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      renderItem={({ item, index }) => (
        <FadeIn delay={Math.min(index, 8) * 45}>
          {renderCard ? renderCard(item, cardWidth) : <ListingCard listing={item} onPress={() => onPressItem(item)} width={cardWidth} />}
        </FadeIn>
      )}
    />
  );
}

// Non-virtualized variant for use inside an outer ScrollView (avoids nesting
// a FlatList inside a ScrollView, which React Native warns against).
export function StaticProductGrid({
  data,
  onPressItem,
  containerWidth,
  horizontalPadding = spacing.md,
  loading,
}: {
  data: Listing[];
  onPressItem: (l: Listing) => void;
  containerWidth: number;
  horizontalPadding?: number;
  loading?: boolean;
}) {
  const { measured, onLayout } = useMeasuredWidth();
  const { numColumns, cardWidth } = computeGrid(measured ?? containerWidth, horizontalPadding, measured != null);

  if (loading) {
    return (
      <View onLayout={onLayout} style={{ paddingHorizontal: horizontalPadding }}>
        <GridSkeleton columns={numColumns} cardWidth={cardWidth} rows={2} gap={GRID_GAP} />
      </View>
    );
  }

  return (
    <View onLayout={onLayout} style={{ flexDirection: "row", flexWrap: "wrap", paddingHorizontal: horizontalPadding, columnGap: GRID_GAP }}>
      {data.map((item, index) => (
        <FadeIn key={item.id} delay={Math.min(index, 8) * 45}>
          <ListingCard listing={item} onPress={() => onPressItem(item)} width={cardWidth} />
        </FadeIn>
      ))}
    </View>
  );
}
