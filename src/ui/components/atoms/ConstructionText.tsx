interface ConstructionTextProps {
  text: string;
}

export function ConstructionText({ text }: ConstructionTextProps) {
  return <p className="wb-construction-text">{text}</p>;
}
