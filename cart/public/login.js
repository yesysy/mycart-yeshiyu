const form = document.querySelector("#loginForm");
const accountInput = document.querySelector("#accountInput");
const passwordInput = document.querySelector("#passwordInput");
const button = document.querySelector("#loginButton");
const message = document.querySelector("#loginMessage");

function setMessage(text, type = "info") {
  message.textContent = text;
  message.dataset.type = type;
}

form.addEventListener("submit", async event => {
  event.preventDefault();

  const account = accountInput.value.trim();
  const password = passwordInput.value;
  if (!account || !password) {
    setMessage("请输入账号和密码", "error");
    return;
  }

  button.disabled = true;
  setMessage("正在登录...");

  try {
    const response = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ account, password })
    });
    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.message || "登录失败");
    }

    setMessage(data.message || "登录成功", "success");
    window.setTimeout(() => {
      window.location.href = "/index.html";
    }, 700);
  } catch (error) {
    setMessage(error.message, "error");
  } finally {
    button.disabled = false;
  }
});
