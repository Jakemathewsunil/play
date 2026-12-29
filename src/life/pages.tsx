import { Travel } from "./travel";
import { Household } from "./household";
import { People } from "./people";
import { Money } from "./finance";
import type { Context } from "../work";
import { Meals } from "./meals";
import { Sticky } from "./sticky";
export default function Lifestyle({ c }: { c: Context }) {
	switch (c.tab) {
		case "People":
			return <People c={c} />;
		case "Household":
			return <Household c={c} />;
		case "Travel":
			return <Travel c={c} />;
		case "Money":
			return <Money c={c} />;
		case "Meals":
			return <Meals c={c} />;
		case "Important Shit":
			return <Sticky c={c} />;
	}
}
