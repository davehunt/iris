import { render } from "preact";
import { DialogHost } from "./components/Dialogs.jsx";
import { Header } from "./components/Header.jsx";
import { Home } from "./pages/Home.jsx";
import { Create } from "./pages/Create.jsx";
import { Diagnostics } from "./pages/Diagnostics.jsx";
import { route } from "./router.js";
import { start } from "./store.js";
import "./styles.css";

const App = () => {
  const path = route.value;
  const Page = path.startsWith("/create") ? Create : path.startsWith("/diagnostics") ? Diagnostics : Home;
  return (
    <>
      <Header />
      <div class="page"><Page /></div>
      <DialogHost />
    </>
  );
};

render(<App />, document.getElementById("app"));
start();
