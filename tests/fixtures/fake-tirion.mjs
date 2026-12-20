const prompt = process.argv[process.argv.indexOf("--prompt") + 1] ?? "";
if (prompt.includes("hang")) {
  setTimeout(() => process.exit(0), 5000);
} else if (prompt.includes("fail")) {
  process.exit(3);
} else {
  console.log(`args: ${process.argv.slice(2).join(" ")}`);
}
