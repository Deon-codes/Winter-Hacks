import { Image, View } from "react-native";
import { router } from "expo-router";
import { useEffect } from "react";
import { T, lilac } from "../ui";
import { useApp } from "../state";
export default function Splash() {
  const { ready, user } = useApp();
  useEffect(() => {
    if (ready) {
      const id = setTimeout(
        () =>
          router.replace(
            user.signed ? (user.rooms.length ? "/Home" : "/Setup") : "/Welcome",
          ),
        950,
      );
      return () => clearTimeout(id);
    }
  }, [ready, user]);
  return (
    <View style={{ backgroundColor: lilac, flex: 1, justifyContent: "center" }}>
      <Image source={require("../fresco-logo.png")} style={{ width: 320, height: 160, alignSelf: "center" }} resizeMode="contain" />
    </View>
  );
}
