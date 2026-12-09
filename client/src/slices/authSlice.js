import { createSlice } from "@reduxjs/toolkit";

function getStoredToken() {
  const stored = localStorage.getItem("token");
  if (!stored) return null;

  try {
    const token = JSON.parse(stored);
    return typeof token === "string" ? token : null;
  } catch {
    return stored;
  }
}

const token = getStoredToken();

const initialState = {
  signUpData: null,
  loading: false,
  token,
  isAuthenticated: !!token,
};

const authSlice = createSlice({
  name: "auth",
  initialState: initialState,
  reducers: {
    setSignUpData(state, value) {
      state.signUpData = value.payload;
    },
    setLoading(state, value) {
      state.loading = value.payload;
    },
    setToken(state, value) {
      state.token = value.payload;
      state.isAuthenticated = Boolean(value.payload);
    },
  },
});
export const { setSignUpData, setLoading, setToken } = authSlice.actions;
export default authSlice.reducer;
