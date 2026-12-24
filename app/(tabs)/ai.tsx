import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors, layout, radius, shadow, spacing, typography } from "../../constants/theme";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Divider } from "../../components/ui/Divider";

const steps = [
  { title: "Add photos", body: "Upload a handful of photos — interior, exterior, key rooms." },
  { title: "Add the address", body: "Just the city or area. That's it." },
  { title: "Add your price", body: "The rent or asking price, plus deposit and utilities if you know them." },
  { title: "Answer Suzi’s questions", body: "Rooms, size and what the home has. She only writes what you tell her." },
];

/** Center tab, Airbnb "Trips"-style page: large title, hero card and numbered steps. */
export default function AiHubScreen() {
  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.title}>Suzi</Text>

        <View style={styles.hero}>
          <View style={styles.heroBody}>
            <Text style={styles.heroTitle}>Upload photos. Suzi writes the listing.</Text>
            <Text style={styles.heroText}>
              Answer a few questions and Suzi writes the description and FAQ. Then she answers buyers’ and tenants’ questions from what you told her.
            </Text>
            <Button label="Upload photos" icon="camera-outline" style={{ marginTop: spacing.lg }} onPress={() => router.push("/create-listing")} />
          </View>
        </View>

        <Divider />

        <Text style={styles.sectionTitle}>It’s easy to get started</Text>
        {steps.map((s, i) => (
          <View key={s.title} style={[styles.step, i === steps.length - 1 && { borderBottomWidth: 0 }]}>
            <Text style={styles.stepNumber}>{i + 1}</Text>
            <View style={{ flex: 1 }}>
              <Text style={styles.stepTitle}>{s.title}</Text>
              <Text style={styles.stepBody}>{s.body}</Text>
            </View>
          </View>
        ))}

        <Divider />

        <Card variant="flat" style={{ marginTop: spacing.xl }}>
          <View style={styles.noteRow}>
            <Ionicons name="information-circle-outline" size={22} color={colors.text} />
            <Text style={styles.noteTitle}>What Suzi does not do</Text>
          </View>
          <Text style={styles.noteBody}>
            Zouza does not process payments, hold deposits, collect rent, or provide legal, tax or financial advice. Suzi handles
            marketing and communication — the agreement is always direct between owner and tenant or buyer.
          </Text>
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.xl, paddingBottom: spacing.xxl + layout.tabBarHeight },
  title: { ...typography.display, color: colors.text, marginBottom: spacing.lg },
  hero: { backgroundColor: colors.white, borderRadius: radius.lg, overflow: "hidden", ...shadow.card },
  heroBody: { padding: spacing.lg },
  heroTitle: { ...typography.h2, color: colors.text },
  heroText: { ...typography.body, color: colors.textSecondary, marginTop: spacing.sm },
  sectionTitle: { ...typography.h2, color: colors.text, marginBottom: spacing.md },
  step: { flexDirection: "row", gap: spacing.md, paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.divider },
  stepNumber: { ...typography.h3, color: colors.text, width: 24 },
  stepTitle: { ...typography.bodyBold, color: colors.text },
  stepBody: { ...typography.small, color: colors.textSecondary, marginTop: 2 },
  noteRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginBottom: spacing.sm },
  noteTitle: { ...typography.bodyBold, color: colors.text },
  noteBody: { ...typography.small, color: colors.textSecondary },
});
