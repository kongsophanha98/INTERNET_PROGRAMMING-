<script setup lang="ts">
import { computed, reactive, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useAuthStore } from "../stores/auth";
import { hasErrors, validateLogin, validateRegister } from "../validation";

const auth = useAuthStore();
const route = useRoute();
const router = useRouter();

// One page for both: "Log in" and "Create an account"
const mode = ref<"login" | "register">("login");
const form = reactive({ name: "", email: "", password: "" });
const submitted = ref(false);
const pending = ref(false);
const serverError = ref<string | null>(null);

const errors = computed<Record<string, string | undefined>>(() =>
  mode.value === "login" ? validateLogin(form) : validateRegister(form),
);

function switchMode() {
  mode.value = mode.value === "login" ? "register" : "login";
  submitted.value = false;
  serverError.value = null;
}

async function onSubmit() {
  submitted.value = true;
  serverError.value = null;
  if (hasErrors(errors.value)) return;
  pending.value = true;
  try {
    const credentials = { email: form.email.trim(), password: form.password };
    if (mode.value === "login") await auth.login(credentials);
    else await auth.register({ ...credentials, name: form.name.trim() });
    // Go back to the page that sent us here, if any. Only accept paths inside the app.
    const redirect = typeof route.query.redirect === "string" && route.query.redirect.startsWith("/")
      ? route.query.redirect
      : "/";
    await router.push(redirect);
  } catch (e) {
    serverError.value = e instanceof Error ? e.message : "Something went wrong.";
  } finally {
    pending.value = false;
  }
}
</script>

<template>
  <section class="card">
    <h1>{{ mode === "login" ? "Log in" : "Create an account" }}</h1>
    <p v-if="route.query.redirect" class="hint">Please log in to continue.</p>
    <p v-if="serverError" class="error" role="alert">{{ serverError }}</p>

    <form novalidate @submit.prevent="onSubmit">
      <template v-if="mode === 'register'">
        <label>
          Name
          <input v-model="form.name" name="name" autocomplete="name" />
        </label>
        <p v-if="submitted && errors.name" class="error">{{ errors.name }}</p>
      </template>

      <label>
        Email
        <input v-model="form.email" name="email" type="email" autocomplete="email" />
      </label>
      <p v-if="submitted && errors.email" class="error">{{ errors.email }}</p>

      <label>
        Password
        <input
          v-model="form.password"
          name="password"
          type="password"
          :autocomplete="mode === 'login' ? 'current-password' : 'new-password'"
        />
      </label>
      <p v-if="submitted && errors.password" class="error">{{ errors.password }}</p>

      <button type="submit" :disabled="pending">
        {{ pending ? "Please wait..." : mode === "login" ? "Log in" : "Create account" }}
      </button>
    </form>

    <button class="link" type="button" @click="switchMode">
      {{ mode === "login" ? "No account yet? Create one" : "Already have an account? Log in" }}
    </button>
  </section>
</template>

<style scoped>
.card { background: white; border-radius: 10px; padding: 24px; max-width: 400px; margin: 24px auto; }
form { display: flex; flex-direction: column; gap: 8px; }
label { display: flex; flex-direction: column; gap: 4px; font-weight: 600; }
.error { color: #d73a49; margin: 0; font-size: 0.9rem; }
.hint { color: #6b7280; }
form button { align-self: flex-start; margin-top: 8px; }
.link { background: none; color: #3178c6; padding: 0; margin-top: 16px; }
</style>
