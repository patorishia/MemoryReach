// Load p5 after the page is visible so the menu can render immediately.
function loadP5(url) {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    const timer = setTimeout(() => {
      script.remove();
      reject(new Error("Tempo de carregamento excedido"));
    }, 15000);
    script.src = url;
    script.onload = () => { clearTimeout(timer); resolve(); };
    script.onerror = () => { clearTimeout(timer); reject(new Error("Falha de carregamento")); };
    document.head.appendChild(script);
  });
}

window.addEventListener("load", async () => {
  try {
    await loadP5("https://cdn.jsdelivr.net/npm/p5@1.11.10/lib/p5.min.js");
  } catch (error) {
    try {
      await loadP5("https://cdnjs.cloudflare.com/ajax/libs/p5.js/1.11.10/p5.min.js");
    } catch (fallbackError) {
      document.getElementById("notice").textContent =
        "Não foi possível carregar o motor do jogo. Verifica a ligação à Internet e recarrega a página.";
      for (const button of document.querySelectorAll(".menu-buttons button")) button.disabled = true;
    }
  }
});
