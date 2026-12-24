import { openSignIn } from "../hooks/useSignInGate";
import React from "react";
import { Platform, View } from "react-native";
import { NavigationContainer, DefaultTheme, useIsFocused } from "@react-navigation/native";
import { FocusSettle, PageFade } from "../components/Motion";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { useAuth } from "../api/AuthContext";
import SignInPrompt from "../components/SignInPrompt";
import { Camera, MessageCircle, UserRound } from "lucide-react-native";
import { useTheme } from "../theme/ThemeContext";
import { DEFAULT_ACCENT } from "../theme/theme";
import { useResponsive } from "../hooks/useResponsive";
import { navigationRef } from "./navigationRef";
import FloatingTabBar from "../components/FloatingTabBar";
import { useNotifications } from "../api/NotificationsContext";

import OnboardingScreen from "../screens/OnboardingScreen";
import HomeScreen from "../screens/HomeScreen";
import SearchScreen from "../screens/SearchScreen";
import SellScreen from "../screens/SellScreen";
import MyListingsScreen from "../screens/MyListingsScreen";
import ProfileScreen from "../screens/ProfileScreen";
import ChatsScreen from "../screens/ChatsScreen";
import ProductDetailScreen from "../screens/ProductDetailScreen";
import ChatThreadScreen from "../screens/ChatThreadScreen";
import SellerProfileScreen from "../screens/SellerProfileScreen";
import FavoritesScreen from "../screens/FavoritesScreen";
import EditProfileScreen from "../screens/EditProfileScreen";
import AppearanceScreen from "../screens/AppearanceScreen";
import { ChangeEmailScreen, ChangePhoneScreen } from "../screens/ChangeContactScreen";
import CategoriesScreen from "../screens/CategoriesScreen";
import LegalScreen from "../screens/LegalScreen";
import HelpScreen from "../screens/HelpScreen";
import StatusScreen from "../screens/StatusScreen";
import MascotScreen from "../screens/MascotScreen";
import IbayBrowseScreen from "../screens/IbayBrowseScreen";
import IbayItemScreen from "../screens/IbayItemScreen";
import PurchasesScreen from "../screens/PurchasesScreen";
import BuyAdScreen from "../screens/BuyAdScreen";
import BoostScreen from "../screens/BoostScreen";
import BuyForYouScreen from "../screens/BuyForYouScreen";
import EditListingScreen from "../screens/EditListingScreen";
import NotificationsScreen from "../screens/NotificationsScreen";
import SavedSearchesScreen from "../screens/SavedSearchesScreen";
import BlockedUsersScreen from "../screens/BlockedUsersScreen";
import VerifyScreen from "../screens/VerifyScreen";
import SellerAccountScreen from "../screens/SellerAccountScreen";
import RideAlongScreen from "../screens/RideAlongScreen";
import DropPinScreen from "../screens/DropPinScreen";
import StoreApplyScreen from "../screens/StoreApplyScreen";
import EditStoreScreen from "../screens/EditStoreScreen";
import StoreScreen from "../screens/StoreScreen";
import TestCheckoutScreen from "../screens/TestCheckoutScreen";
import OrdersScreen from "../screens/OrdersScreen";
import OrderDetailScreen from "../screens/OrderDetailScreen";
import SafetyScreen from "../screens/SafetyScreen";
import AlibePayScreen from "../screens/AlibePayScreen";

const Stack = createNativeStackNavigator();

// URL paths for web (and shared links): /listing/abc opens that listing.
// Browser tab and search-result titles, per page.
const TITLES: Record<string, string> = {
  HomeTab: "Alibe Maldives: Buy and Sell Online | Phones, Cars, Furniture",
  SearchTab: "Browse items for sale in the Maldives | Alibe",
  SellTab: "Sell on Alibe: free to list in the Maldives",
  ChatsTab: "Chats | Alibe",
  ProfileTab: "Your profile | Alibe",
  Help: "Help and FAQ | Alibe Maldives",
  Safety: "How Alibe keeps you safe | Alibe",
  AlibePay: "Alibe Pay: get the item or your money back | Alibe",
  Privacy: "Privacy policy | Alibe",
  Terms: "Terms of use | Alibe",
  Status: "System status | Alibe",
  Store: "Store | Alibe Maldives",
  SellerProfile: "Seller | Alibe Maldives",
  ProductDetail: "For sale in the Maldives | Alibe",
};
function pageTitle(name?: string, params?: Record<string, string>) {
  if (name === "Categories" && params?.slug) {
    const words = params.slug.replace(/-/g, " ");
    return `${words.charAt(0).toUpperCase()}${words.slice(1)} for sale in the Maldives | Alibe`;
  }
  return (name && TITLES[name]) || "Alibe Maldives: Buy and Sell Online";
}

const linking = {
  // alibe://listing/123 from other apps, and alibe.online links on the web.
  prefixes: ["alibe://", "https://alibe.online", "https://www.alibe.online"],
  config: {
    screens: {
      Tabs: { screens: { HomeTab: "", SearchTab: "search", SellTab: "sell", ChatsTab: "chats", ProfileTab: "profile" } },
      ProductDetail: "listing/:id",
      SellerProfile: "seller/:id",
      Store: "store/:slug",
      SellerAccount: "seller-account",
      Verify: "verify",
      StoreApply: "register-store",
      EditStore: "edit-store",
      ChatThread: "chat/:id",
      OrderDetail: "order/:id",
      RideAlong: "order/:id/ride-along",
      DropPin: "order/:id/drop-pin",
      Safety: "safety",
      AlibePay: "alibe-pay",
      Privacy: "privacy",
      Terms: "terms",
      MyListings: "my-listings",
      Favorites: "saved",
      Notifications: "notifications",
      SavedSearches: "saved-searches",
      EditProfile: "settings",
      Appearance: "appearance",
      IbayBrowse: "ibay",
      IbayItem: "ibay/:id",
      Categories: "categories/:slug?",
      Status: "status",
      Mascot: "mascot",
      Help: "help/:topic?",
      Purchases: "purchases",
      TestCheckout: "pay/bml/:id",
      Orders: "orders",
      BuyAd: "advertise",
      Boost: "boost/:id",
      BuyForYou: "buy-for-you/:id",
    },
  },
};
const Tab = createBottomTabNavigator();


// Each tab screen settles in (slight rise + fade) when you switch to it.
function settle<P extends object>(Screen: React.ComponentType<P>) {
  // Memoised, so switching tabs doesn't re-render the whole screen just to
  // play the settle.
  const Memo = React.memo(Screen) as unknown as React.ComponentType<P>;
  return function Settled(props: P) {
    const focused = useIsFocused();
    return (
      <FocusSettle focused={focused}>
        <Memo {...props} />
      </FocusSettle>
    );
  };
}
// Tabs that need an account show guests a sign-in prompt instead of an empty
// shell (a "?" profile, a sell form they can't post).
function forMembers<P extends object>(Screen: React.ComponentType<P>, prompt: React.ComponentProps<typeof SignInPrompt>) {
  return function MembersOnly(props: P) {
    const { user } = useAuth();
    return user ? <Screen {...props} /> : <SignInPrompt {...prompt} />;
  };
}
const HomeTabScreen = settle(HomeScreen);
const SearchTabScreen = settle(SearchScreen);
const SellTabScreen = settle(forMembers(SellScreen, { icon: Camera, mascot: "phone", title: "Sell something", message: "Sign in to post an item. It takes a minute, and buyers can message you straight away." }));
const ChatsTabScreen = settle(forMembers(ChatsScreen, { icon: MessageCircle, title: "Your chats", message: "Sign in to message sellers, make offers and follow your orders." }));
const ProfileTabScreen = settle(forMembers(ProfileScreen, { icon: UserRound, title: "Your profile", message: "Sign in to see your orders, saved items and listings." }));

function Tabs() {
  const { isDesktopWeb } = useResponsive();
  const { data: notifications } = useNotifications();
  const { user } = useAuth();

  return (
    <Tab.Navigator
      // Guests can use Home and Search; the other tabs need an account.
      screenListeners={({ route }) => ({
        tabPress: (e) => {
          if (!user && route.name !== "HomeTab" && route.name !== "SearchTab") {
            e.preventDefault();
            openSignIn();
          }
        },
      })}
      // Desktop web uses the top nav bar instead.
      tabBar={(props) => (isDesktopWeb ? null : <FloatingTabBar {...props} />)}
      // Tabs you've left stop re-rendering until you come back (phone apps).
      screenOptions={{ headerShown: false, freezeOnBlur: true }}
    >
      <Tab.Screen name="HomeTab" component={HomeTabScreen} options={{ title: "Home" }} />
      <Tab.Screen name="SearchTab" component={SearchTabScreen} options={{ title: "Search" }} />
      <Tab.Screen name="SellTab" component={SellTabScreen} options={{ title: "Sell" }} />
      <Tab.Screen
        name="ChatsTab"
        component={ChatsTabScreen}
        options={{
          title: "Chats",
          // Unread message count, so a new message is visible from any tab.
          tabBarBadge: notifications.unreadChats ? (notifications.unreadChats > 99 ? "99+" : notifications.unreadChats) : undefined,
        }}
      />
      <Tab.Screen name="ProfileTab" component={ProfileTabScreen} options={{ title: "Profile" }} />
    </Tab.Navigator>
  );
}

export default function RootNavigator() {
  const { user, isLoading } = useAuth();
  const { colors } = useTheme();

  // Until sign-in state is known, the animated splash (App.tsx) covers this.
  if (isLoading) return <View style={{ flex: 1, backgroundColor: DEFAULT_ACCENT }} />;

  return (
    <NavigationContainer
      ref={navigationRef}
      linking={linking as any}
      theme={{ ...DefaultTheme, colors: { ...DefaultTheme.colors, background: colors.background, primary: colors.primary } }}
      documentTitle={{ formatter: (_options, route) => pageTitle(route?.name, route?.params as Record<string, string> | undefined) }}
    >
      {/* Every pushed screen renders its own compact ScreenHeader, so native headers stay off. */}
      {/* iOS gets its native push (with the parallax and the edge swipe back);
          Android gets the same smooth native slide ("ios_from_right", run
          by the system, not JavaScript); the website fades each new page in.
          Screens underneath stop re-rendering while covered. */}
      <Stack.Navigator
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
          animation: Platform.OS === "android" ? "ios_from_right" : "default",
          gestureEnabled: true,
          freezeOnBlur: true,
        }}
        screenLayout={Platform.OS === "web" ? ({ children }) => <PageFade>{children}</PageFade> : undefined}
      >
        {!user ? (
          <>
            {/* Guests start at the welcome screen but can look around: browsing,
                items, sellers and stores work signed out (shared links open
                straight to the item). Anything needing an account opens
                sign-in (src/hooks/useSignInGate.ts). */}
            <Stack.Screen name="Onboarding" component={OnboardingScreen} options={{ animation: "fade" }} />
            <Stack.Screen name="Tabs" component={Tabs} options={{ animation: "fade" }} />
            <Stack.Screen name="ProductDetail" component={ProductDetailScreen} />
            <Stack.Screen name="SellerProfile" component={SellerProfileScreen} />
            <Stack.Screen name="Store" component={StoreScreen} />
            <Stack.Screen name="Categories" component={CategoriesScreen} />
            <Stack.Screen name="Safety" component={SafetyScreen} />
            <Stack.Screen name="AlibePay" component={AlibePayScreen} />
          </>
        ) : (
          <>
            <Stack.Screen name="Tabs" component={Tabs} options={{ animation: "fade" }} />
            <Stack.Screen name="ProductDetail" component={ProductDetailScreen} />
            <Stack.Screen name="ChatThread" component={ChatThreadScreen} />
            <Stack.Screen name="MyListings" component={MyListingsScreen} />
            <Stack.Screen name="SellerProfile" component={SellerProfileScreen} />
            <Stack.Screen name="Favorites" component={FavoritesScreen} />
            <Stack.Screen name="EditProfile" component={EditProfileScreen} />
            <Stack.Screen name="Appearance" component={AppearanceScreen} />
            <Stack.Screen name="ChangePhone" component={ChangePhoneScreen} />
            <Stack.Screen name="ChangeEmail" component={ChangeEmailScreen} />
            <Stack.Screen name="Categories" component={CategoriesScreen} />
            <Stack.Screen name="IbayBrowse" component={IbayBrowseScreen} />
            <Stack.Screen name="IbayItem" component={IbayItemScreen} />
            <Stack.Screen name="Purchases" component={PurchasesScreen} />
            <Stack.Screen name="BuyAd" component={BuyAdScreen} />
            <Stack.Screen name="Boost" component={BoostScreen} />
            <Stack.Screen name="BuyForYou" component={BuyForYouScreen} />
            <Stack.Screen name="EditListing" component={EditListingScreen} />
            <Stack.Screen name="Notifications" component={NotificationsScreen} />
            <Stack.Screen name="SavedSearches" component={SavedSearchesScreen} />
            <Stack.Screen name="BlockedUsers" component={BlockedUsersScreen} />
            <Stack.Screen name="Verify" component={VerifyScreen} />
            <Stack.Screen name="SellerAccount" component={SellerAccountScreen} />
            <Stack.Screen name="StoreApply" component={StoreApplyScreen} />
            <Stack.Screen name="EditStore" component={EditStoreScreen} />
            <Stack.Screen name="Store" component={StoreScreen} />
            <Stack.Screen name="TestCheckout" component={TestCheckoutScreen} options={{ animation: "fade" }} />
            <Stack.Screen name="Orders" component={OrdersScreen} />
            <Stack.Screen name="OrderDetail" component={OrderDetailScreen} />
            <Stack.Screen name="RideAlong" component={RideAlongScreen} />
            <Stack.Screen name="DropPin" component={DropPinScreen} />
            <Stack.Screen name="Safety" component={SafetyScreen} />
            <Stack.Screen name="AlibePay" component={AlibePayScreen} />
          </>
        )}
        {/* alibe.online/status, /privacy and /terms work signed in or out (the app stores link to them). */}
        <Stack.Screen name="Status" component={StatusScreen} />
        <Stack.Screen name="Mascot" component={MascotScreen} />
        <Stack.Screen name="Help" component={HelpScreen} />
        <Stack.Screen name="Privacy" component={LegalScreen} />
        <Stack.Screen name="Terms" component={LegalScreen} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
