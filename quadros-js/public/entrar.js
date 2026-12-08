"use strict";
document.getElementById("f").addEventListener("submit", async (e) => {
  e.preventDefault();
  const erro = document.getElementById("erro");
  erro.hidden = true;
  let r;
  try {
    r = await fetch("/api/entrar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: document.getElementById("email").value, senha: document.getElementById("senha").value }),
    });
  } catch {
    erro.textContent = "Sem conexão com o servidor.";
    erro.hidden = false;
    return;
  }
  if (r.ok) { location.href = "/"; return; }
  erro.textContent = (await r.json().catch(() => ({}))).erro || "Não foi possível entrar.";
  erro.hidden = false;
});
