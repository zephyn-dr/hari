import { useState, useEffect, useRef } from 'react';
import { MessageSquare, Send, Upload, X, Bot, User, FileText, CheckCircle, AlertTriangle } from 'lucide-react';

interface Message {
  id: string;
  type: 'user' | 'ai';
  content: string;
  timestamp: Date;
  fileAttachment?: {
    name: string;
    type: string;
    content: string;
  };
}

interface AssessmentSuggestion {
  title: string;
  description: string;
  duration_minutes: number;
  assessment_type: string;
  questions: Array<{
    question_text: string;
    option_a: string;
    option_b: string;
    option_c: string;
    option_d: string;
    correct_answer: 'A' | 'B' | 'C' | 'D';
    points: number;
  }>;
}

interface MiniAIProps {
  userRole: 'student' | 'staff';
  isEnabled: boolean;
  userInfo: any;
  onCreateAssessment?: (assessment: AssessmentSuggestion) => void;
}

export function MiniAI({ userRole, isEnabled, userInfo, onCreateAssessment }: MiniAIProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputText, setInputText] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [showAssessmentPreview, setShowAssessmentPreview] = useState(false);
  const [suggestedAssessment, setSuggestedAssessment] = useState<AssessmentSuggestion | null>(null);
  const [conversationContext, setConversationContext] = useState<string[]>([]);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Load messages from localStorage on component mount
  useEffect(() => {
    const storageKey = `miniAI_messages_${userRole}_${userInfo?.id || 'unknown'}`;
    const storedMessages = localStorage.getItem(storageKey);
    if (storedMessages) {
      try {
        const parsed = JSON.parse(storedMessages).map((msg: any) => ({
          ...msg,
          timestamp: new Date(msg.timestamp)
        }));
        setMessages(parsed);
      } catch (error) {
        console.error('Failed to load stored messages:', error);
      }
    } else {
      // Add welcome message for new users
      const welcomeMessage: Message = {
        id: 'welcome-' + Date.now(),
        type: 'ai',
        content: userRole === 'staff' 
          ? `Hello ${userInfo?.name || 'Staff'}! I'm your AI assistant. I can help you analyze documents, create assessments, and answer questions. Upload files or type "create an assessment" to get started!`
          : `Hello ${userInfo?.name || 'Student'}! I'm your study assistant. I can help you with questions about your subjects, provide explanations, and study tips. How can I help you today?`,
        timestamp: new Date()
      };
      setMessages([welcomeMessage]);
    }
  }, [userRole, userInfo]);

  // Save messages to localStorage whenever messages change
  useEffect(() => {
    if (messages.length > 0) {
      const storageKey = `miniAI_messages_${userRole}_${userInfo?.id || 'unknown'}`;
      localStorage.setItem(storageKey, JSON.stringify(messages));
    }
  }, [messages, userRole, userInfo]);

  // Auto-scroll to bottom when new messages are added
  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleSendMessage = async () => {
    if ((!inputText.trim() && !uploadedFile) || isLoading) return;

    const userMessage: Message = {
      id: 'user-' + Date.now(),
      type: 'user',
      content: inputText.trim(),
      timestamp: new Date(),
      fileAttachment: uploadedFile ? {
        name: uploadedFile.name,
        type: uploadedFile.type,
        content: await readFileContent(uploadedFile)
      } : undefined
    };

    setMessages(prev => [...prev, userMessage]);
    setInputText('');
    setUploadedFile(null);
    setIsLoading(true);

    // Simulate AI response
    setTimeout(async () => {
      const aiResponse = await generateAIResponse(userMessage);
      setMessages(prev => [...prev, aiResponse]);
      setIsLoading(false);
    }, 1000 + Math.random() * 2000); // Random delay 1-3 seconds
  };

  const readFileContent = (file: File): Promise<string> => {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const content = e.target?.result as string;
        // For demo purposes, we'll use a truncated version of the file content
        resolve(content.substring(0, 1000) + (content.length > 1000 ? '...' : ''));
      };
      reader.readAsText(file);
    });
  };

  const generateAIResponse = async (userMessage: Message): Promise<Message> => {
    const input = userMessage.content.toLowerCase();
    const hasFile = userMessage.fileAttachment;
    
    let response = '';

    // Check for assessment creation request
    if (userRole === 'staff' && (input.includes('create an assessment') || input.includes('create assessment'))) {
      const topic = extractTopicFromInput(input);
      const assessment = generateAssessment(topic, hasFile ? userMessage.fileAttachment : undefined);
      setSuggestedAssessment(assessment);
      setShowAssessmentPreview(true);
      
      response = `I've analyzed your request and created an assessment on "${topic}". Please review the assessment below and let me know if you'd like me to make any changes before we proceed.`;
    }
    // File analysis for staff
    else if (userRole === 'staff' && hasFile) {
      response = analyzeFileForStaff(userMessage.fileAttachment!);
    }
    // General responses based on user role
    else if (userRole === 'student') {
      response = generateStudentResponse(input);
    } else if (userRole === 'staff') {
      response = generateStaffResponse(input);
    }

    return {
      id: 'ai-' + Date.now(),
      type: 'ai',
      content: response,
      timestamp: new Date()
    };
  };

  const extractTopicFromInput = (input: string): string => {
    // Simple topic extraction - in real app, this would use NLP
    const patterns = [
      /create an assessment (?:on|about|for) (.+)/i,
      /create assessment (?:on|about|for) (.+)/i,
      /assessment (?:on|about|for) (.+)/i
    ];
    
    for (const pattern of patterns) {
      const match = input.match(pattern);
      if (match) {
        return match[1].trim();
      }
    }
    
    // Extract keywords from the message
    const words = input.split(' ').filter(word => 
      word.length > 3 && 
      !['create', 'assessment', 'please', 'make', 'generate'].includes(word.toLowerCase())
    );
    
    return words.slice(0, 3).join(' ') || 'General Knowledge';
  };

  const generateAssessment = (topic: string, fileAttachment?: any): AssessmentSuggestion => {
    // In a real app, this would use AI/ML to generate relevant questions
    // For demo, we'll create template questions based on topic
    
    const sampleQuestions = [
      {
        question_text: `What is the fundamental concept of ${topic}?`,
        option_a: `${topic} is primarily about theoretical concepts`,
        option_b: `${topic} focuses on practical applications`,
        option_c: `${topic} combines both theory and practice`,
        option_d: `${topic} is purely mathematical`,
        correct_answer: 'C' as const,
        points: 2
      },
      {
        question_text: `Which of the following is most important in ${topic}?`,
        option_a: 'Understanding basic principles',
        option_b: 'Memorizing formulas',
        option_c: 'Practical implementation',
        option_d: 'All of the above',
        correct_answer: 'D' as const,
        points: 2
      },
      {
        question_text: `How does ${topic} relate to real-world applications?`,
        option_a: 'It has limited practical use',
        option_b: 'It is widely used in industry',
        option_c: 'It is only used in research',
        option_d: 'It has no real-world applications',
        correct_answer: 'B' as const,
        points: 1
      }
    ];

    return {
      title: `${topic} Assessment`,
      description: `Comprehensive assessment covering key concepts and applications of ${topic}`,
      duration_minutes: 30,
      assessment_type: 'test',
      questions: sampleQuestions
    };
  };

  const analyzeFileForStaff = (file: any): string => {
    const fileType = file.type.toLowerCase();
    const fileName = file.name.toLowerCase();
    
    if (fileType.includes('pdf') || fileName.includes('.pdf')) {
      return `📄 **PDF Analysis Complete**\n\nI've analyzed your PDF document "${file.name}". Here are the key insights:\n\n• **Document Type**: Educational/Academic content\n• **Main Topics**: The document covers several key concepts that could be used for assessment creation\n• **Suggested Use**: This content would work well for creating multiple-choice questions\n• **Recommendation**: Use "create an assessment" command to generate questions based on this content\n\nWould you like me to create an assessment based on this document?`;
    }
    
    if (fileType.includes('text') || fileName.includes('.txt')) {
      return `📝 **Text File Analysis**\n\nAnalyzed "${file.name}" successfully:\n\n• **Content Length**: ${file.content.length} characters\n• **Key Topics Identified**: Based on content analysis\n• **Assessment Potential**: High - contains structured information suitable for question generation\n\nTo create an assessment from this content, simply type "create an assessment on [topic name]"`;
    }
    
    if (fileType.includes('doc') || fileName.includes('.doc')) {
      return `📋 **Document Analysis**\n\nProcessed "${file.name}":\n\n• **Format**: Word document content\n• **Educational Value**: Suitable for assessment creation\n• **Topics**: Multiple concepts identified\n\nReady to help you create assessments or answer questions about this content!`;
    }
    
    return `📁 **File Processed**\n\nAnalyzed "${file.name}":\n\n• **File Type**: ${file.type}\n• **Status**: Successfully processed\n• **Next Steps**: I can help you create assessments or provide insights based on this content\n\nWhat would you like me to help you with regarding this file?`;
  };

  const generateGeneralResponse = (input: string, context: string, role: 'student' | 'staff'): string => {
    const responses = [
      `I understand you're asking about: "${input}"

As your AI assistant, I can help you with:

📚 **Academic Subjects:**
• Mathematics (all levels from basic to advanced calculus)
• Computer Science & Programming (all languages)
• Physics, Chemistry, Biology
• Engineering concepts
• Statistics and Data Analysis

💻 **Technical Skills:**
• Code generation and debugging
• Algorithm design and analysis
• Database design and SQL
• Web development (HTML, CSS, JavaScript, React)
• Software engineering principles

🎓 **Study Support:**
• Concept explanations with examples
• Problem-solving strategies
• Step-by-step solutions
• Code reviews and optimization
• Research assistance

Could you provide more specific details about what you'd like to learn or solve? The more specific your question, the better I can assist you!`,

      `Great question! I'm here to help you understand any concept or solve any problem.

**What I Excel At:**
• Breaking down complex topics into simple explanations
• Generating working code in any programming language
• Solving mathematical problems with step-by-step solutions
• Explaining scientific concepts with real-world examples
• Providing multiple approaches to the same problem

**How to Get the Best Help:**
1. Be specific about what you need
2. Mention your current level of understanding
3. Share any code or equations you're working with
4. Let me know your preferred programming language

**Example:** Instead of "help with math," try "solve the quadratic equation x² - 4x + 3 = 0" or "explain derivatives in calculus"

What specific topic or problem would you like to work on?`,

      `I'm your comprehensive AI learning companion! 🤖

**My Capabilities:**
• **Mathematics**: From basic arithmetic to advanced calculus, linear algebra, statistics
• **Programming**: Complete code solutions in Python, JavaScript, Java, C++, and more
• **Computer Science**: Data structures, algorithms, complexity analysis, system design
• **Sciences**: Physics problems, chemistry equations, biology concepts
• **Engineering**: Problem-solving, design principles, technical analysis

**I Provide:**
✓ Step-by-step explanations
✓ Working code examples
✓ Multiple solution approaches
✓ Conceptual understanding
✓ Practical applications

**Your Question:** "${input}"

To give you the most helpful response, could you share:
- What specific aspect you're struggling with?
- What level of explanation you need?
- Any particular approach or language preference?

I'm ready to dive deep into any subject! 🚀`
    ];
    
    return responses[Math.floor(Math.random() * responses.length)];
  };
  
  const generateAlgorithmResponse = (input: string): string => {
    return `⚡ **Algorithm Implementation**

I'll create a complete algorithm solution for you.

**Popular Algorithms I Can Generate:**

**Sorting Algorithms:**
\`\`\`python
# Quick Sort Implementation
def quicksort(arr):
    if len(arr) <= 1:
        return arr
    
    pivot = arr[len(arr) // 2]
    left = [x for x in arr if x < pivot]
    middle = [x for x in arr if x == pivot]
    right = [x for x in arr if x > pivot]
    
    return quicksort(left) + middle + quicksort(right)

# Usage
numbers = [3, 6, 8, 10, 1, 2, 1]
print(quicksort(numbers))  # [1, 1, 2, 3, 6, 8, 10]
\`\`\`

**Search Algorithms:**
\`\`\`python
# Binary Search
def binary_search(arr, target):
    left, right = 0, len(arr) - 1
    
    while left <= right:
        mid = (left + right) // 2
        if arr[mid] == target:
            return mid
        elif arr[mid] < target:
            left = mid + 1
        else:
            right = mid - 1
    
    return -1  # Not found
\`\`\`

**Time Complexities:**
• Quick Sort: O(n log n) average, O(n²) worst
• Binary Search: O(log n)
• Linear Search: O(n)

**What specific algorithm do you need?** I can implement it in any language with full explanations!`;
  };
  
  const generatePythonResponse = (input: string): string => {
    return `🐍 **Python Code Solution**

Here's a complete Python implementation:

\`\`\`python
# Example: Comprehensive Python Solution
class DataProcessor:
    def __init__(self, data):
        self.data = data
        self.processed = []
    
    def filter_data(self, condition):
        """Filter data based on condition"""
        return [item for item in self.data if condition(item)]
    
    def transform_data(self, func):
        """Apply transformation function to each item"""
        return [func(item) for item in self.data]
    
    def analyze_data(self):
        """Perform statistical analysis"""
        if not self.data:
            return None
        
        stats = {
            'count': len(self.data),
            'sum': sum(self.data) if all(isinstance(x, (int, float)) for x in self.data) else 0,
            'average': sum(self.data) / len(self.data) if self.data else 0,
            'max': max(self.data) if self.data else None,
            'min': min(self.data) if self.data else None
        }
        return stats

# Usage Example
processor = DataProcessor([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])

# Filter even numbers
evens = processor.filter_data(lambda x: x % 2 == 0)
print("Even numbers:", evens)  # [2, 4, 6, 8, 10]

# Square all numbers
squares = processor.transform_data(lambda x: x ** 2)
print("Squares:", squares)  # [1, 4, 9, 16, 25, 36, 49, 64, 81, 100]

# Get statistics
stats = processor.analyze_data()
print("Statistics:", stats)
\`\`\`

**Python Features Used:**
• List comprehensions for efficient filtering
• Lambda functions for inline operations
• Class-based organization
• Error handling and validation
• Statistical calculations

**What specific Python functionality do you need?** I can create any Python code from basic scripts to advanced applications!`;
  };
  
  const generateJavaScriptResponse = (input: string): string => {
    return `🌟 **JavaScript Solution**

Here's a complete JavaScript implementation:

\`\`\`javascript
// Modern JavaScript ES6+ Solution
class SmartCalculator {
    constructor() {
        this.history = [];
        this.memory = 0;
    }
    
    // Basic operations
    add(a, b) {
        const result = a + b;
        this.addToHistory('add', a, b, result);
        return result;
    }
    
    subtract(a, b) {
        const result = a - b;
        this.addToHistory('subtract', a, b, result);
        return result;
    }
    
    multiply(a, b) {
        const result = a * b;
        this.addToHistory('multiply', a, b, result);
        return result;
    }
    
    divide(a, b) {
        if (b === 0) {
            throw new Error('Division by zero is not allowed');
        }
        const result = a / b;
        this.addToHistory('divide', a, b, result);
        return result;
    }
    
    // Advanced operations
    power(base, exponent) {
        return Math.pow(base, exponent);
    }
    
    squareRoot(num) {
        if (num < 0) {
            throw new Error('Square root of negative number is not real');
        }
        return Math.sqrt(num);
    }
    
    // Array operations
    calculateStats(numbers) {
        if (!Array.isArray(numbers) || numbers.length === 0) {
            throw new Error('Input must be a non-empty array');
        }
        
        const sum = numbers.reduce((acc, num) => acc + num, 0);
        const average = sum / numbers.length;
        const max = Math.max(...numbers);
        const min = Math.min(...numbers);
        
        return { sum, average, max, min, count: numbers.length };
    }
    
    // Utility methods
    addToHistory(operation, a, b, result) {
        this.history.push({
            operation,
            operands: [a, b],
            result,
            timestamp: new Date().toISOString()
        });
    }
    
    getHistory() {
        return this.history;
    }
    
    clearHistory() {
        this.history = [];
    }
}

// Usage Examples
const calc = new SmartCalculator();

console.log(calc.add(10, 5));        // 15
console.log(calc.multiply(4, 7));    // 28
console.log(calc.power(2, 3));       // 8
console.log(calc.squareRoot(16));    // 4

const numbers = [1, 2, 3, 4, 5];
console.log(calc.calculateStats(numbers));
// { sum: 15, average: 3, max: 5, min: 1, count: 5 }

console.log(calc.getHistory());      // Shows all operations
\`\`\`

**JavaScript Features Demonstrated:**
• ES6+ Classes and methods
• Arrow functions and modern syntax
• Error handling with try/catch
• Array methods (reduce, spread operator)
• Object destructuring and modern patterns

**Need specific JavaScript code?** Tell me what functionality you want, and I'll build it!`;
  };
  
  const generateStudentResponse = (input: string): string => {
    // This function is now replaced by generateIntelligentResponse
    return generateGeneralResponse(input, '', 'student');
  };

  const generateStaffResponse = (input: string): string => {
    // Add the helper functions for student responses
    if (input.includes('assessment') || input.includes('test') || input.includes('exam')) {
      return `I can help you create engaging assessments! Here are some options:\n\n📝 **Quick Assessment Creation**: Type "create an assessment on [topic]"\n📁 **File-Based Questions**: Upload your content and I'll generate questions\n📊 **Assessment Analytics**: I can suggest question types and difficulty levels\n\nWhat type of assessment are you looking to create?`;
    }
    
    if (input.includes('student') || input.includes('grade') || input.includes('performance')) {
      return `Great question about student performance! Here are some insights:\n\n• **Assessment Variety**: Mix question types for better evaluation\n• **Difficulty Balance**: Include easy, medium, and challenging questions\n• **Topic Coverage**: Ensure comprehensive coverage of learning objectives\n\nWould you like help creating an assessment or analyzing existing results?`;
    }
    
    const responses = [
      `As an educational AI assistant, I'm here to help with curriculum planning, assessment creation, and content analysis. Upload files or ask specific questions about teaching materials!`,
      
      `I can assist with various teaching tasks: creating assessments, analyzing educational content, generating study materials, and providing pedagogical insights. What do you need help with today?`,
      
      `Excellent! I specialize in helping educators with content creation and assessment development. Upload documents for analysis or describe what type of educational material you need assistance with.`,
    ];
    
    return responses[Math.floor(Math.random() * responses.length)];
  };
  
  const generateMathResponse = (input: string): string => {
    const mathResponses = [
      `🔢 **Mathematics Help**\n\nFor math problems, I recommend this approach:\n\n1️⃣ **Identify the problem type** (algebra, calculus, geometry)\n2️⃣ **Break down into steps**\n3️⃣ **Apply relevant formulas**\n4️⃣ **Check your answer**\n\n**Example**: For derivatives, use the power rule: d/dx(x^n) = nx^(n-1)\n\nWhat specific math concept do you need help with?`,
      
      `📐 **Math Problem Solving**\n\n**Common Formulas**:\n• Quadratic: ax² + bx + c = 0\n• Distance: d = √[(x₂-x₁)² + (y₂-y₁)²]\n• Area of circle: πr²\n• Derivative chain rule: (f∘g)' = f'(g(x)) × g'(x)\n\n**Steps to solve**:\n1. Read the problem carefully\n2. Identify what's given and what to find\n3. Choose appropriate method\n4. Solve step by step\n\nNeed help with a specific problem?`,
      
      `🧮 **Mathematics Concepts**\n\n**Calculus**: Limits, derivatives, integrals\n**Algebra**: Equations, inequalities, functions\n**Statistics**: Mean, median, standard deviation\n**Probability**: P(A∩B) = P(A) × P(B|A)\n\n**Pro tip**: Practice regularly and understand the 'why' behind formulas!\n\nWhat math topic are you working on?`
    ];
    return mathResponses[Math.floor(Math.random() * mathResponses.length)];
  };
  
  const generateProgrammingResponse = (input: string): string => {
    const programmingResponses = [
      `💻 **Programming Help**\n\n**Code Example - JavaScript Function**:\n\`\`\`javascript\nfunction fibonacci(n) {\n  if (n <= 1) return n;\n  return fibonacci(n-1) + fibonacci(n-2);\n}\nconsole.log(fibonacci(10)); // Output: 55\n\`\`\`\n\n**Best Practices**:\n✅ Use meaningful variable names\n✅ Write comments for complex logic\n✅ Handle edge cases\n✅ Test your code\n\nWhat programming concept do you need help with?`,
      
      `🚀 **Coding Solutions**\n\n**Python Example - Sorting Algorithm**:\n\`\`\`python\ndef bubble_sort(arr):\n    n = len(arr)\n    for i in range(n):\n        for j in range(0, n-i-1):\n            if arr[j] > arr[j+1]:\n                arr[j], arr[j+1] = arr[j+1], arr[j]\n    return arr\n\nprint(bubble_sort([64, 34, 25, 12]))\n\`\`\`\n\n**Key Concepts**: Loops, conditionals, data manipulation\n\nNeed help with a specific programming problem?`,
      
      `⚡ **Programming Fundamentals**\n\n**Variables**: Store data values\n**Functions**: Reusable code blocks\n**Arrays/Lists**: Store multiple values\n**Loops**: Repeat operations\n**Conditionals**: Make decisions\n\n**Sample Code Structure**:\n\`\`\`javascript\n// Input\nlet data = [1, 2, 3, 4, 5];\n\n// Process\nlet result = data.map(x => x * 2);\n\n// Output\nconsole.log(result); // [2, 4, 6, 8, 10]\n\`\`\`\n\nWhat programming language or concept interests you?`
    ];
    return programmingResponses[Math.floor(Math.random() * programmingResponses.length)];
  };
  
  const generateDataStructureResponse = (input: string): string => {
    const dsResponses = [
      `🗂️ **Data Structures Guide**\n\n**Array**: Fixed-size, indexed collection\n\`\`\`python\narr = [1, 2, 3, 4, 5]\nprint(arr[0])  # Access: O(1)\n\`\`\`\n\n**Linked List**: Dynamic, node-based\n\`\`\`python\nclass Node:\n    def __init__(self, data):\n        self.data = data\n        self.next = None\n\`\`\`\n\n**Stack**: LIFO (Last In, First Out)\n**Queue**: FIFO (First In, First Out)\n\nWhich data structure do you want to explore?`,
      
      `📊 **Advanced Data Structures**\n\n**Binary Tree Implementation**:\n\`\`\`python\nclass TreeNode:\n    def __init__(self, val=0):\n        self.val = val\n        self.left = None\n        self.right = None\n\ndef inorder_traversal(root):\n    if root:\n        inorder_traversal(root.left)\n        print(root.val)\n        inorder_traversal(root.right)\n\`\`\`\n\n**Hash Table**: O(1) average lookup\n**Heap**: Priority queue operations\n\nNeed help with implementation or algorithms?`,
      
      `🔍 **Data Structure Comparison**\n\n| Structure | Access | Search | Insert | Delete |\n|-----------|--------|--------|--------|---------|\n| Array     | O(1)   | O(n)   | O(n)   | O(n)   |\n| LinkedList| O(n)   | O(n)   | O(1)   | O(1)   |\n| BST       | O(logn)| O(logn)| O(logn)| O(logn)|\n| Hash      | O(1)   | O(1)   | O(1)   | O(1)   |\n\n**Choose based on**:\n• Frequent access → Array\n• Dynamic size → Linked List\n• Fast search → Hash Table\n\nWhat's your specific use case?`
    ];
    return dsResponses[Math.floor(Math.random() * dsResponses.length)];
  };
  
  const generateOOPResponse = (input: string): string => {
    const oopResponses = [
      `🏗️ **Object-Oriented Programming**\n\n**Class Example**:\n\`\`\`python\nclass Student:\n    def __init__(self, name, age):\n        self.name = name  # Attribute\n        self.age = age\n    \n    def study(self):  # Method\n        return f"{self.name} is studying"\n\n# Create object\nstudent1 = Student("Alice", 20)\nprint(student1.study())\n\`\`\`\n\n**4 Pillars**:\n🔒 **Encapsulation**: Data hiding\n🧬 **Inheritance**: Code reuse\n🎭 **Polymorphism**: Multiple forms\n🎨 **Abstraction**: Simplified interface\n\nWhich OOP concept needs clarification?`,
      
      `🔄 **Inheritance & Polymorphism**\n\n\`\`\`java\n// Base class\nclass Animal {\n    public void makeSound() {\n        System.out.println("Some sound");\n    }\n}\n\n// Derived classes\nclass Dog extends Animal {\n    @Override\n    public void makeSound() {\n        System.out.println("Woof!");\n    }\n}\n\nclass Cat extends Animal {\n    @Override\n    public void makeSound() {\n        System.out.println("Meow!");\n    }\n}\n\`\`\`\n\n**Benefits**: Code reusability, maintainability, extensibility\n\nNeed help with a specific OOP design pattern?`,
      
      `⚙️ **OOP Design Principles**\n\n**SOLID Principles**:\n📝 **S**ingle Responsibility\n📂 **O**pen/Closed\n🔄 **L**iskov Substitution\n🔌 **I**nterface Segregation\n🔀 **D**ependency Inversion\n\n**Encapsulation Example**:\n\`\`\`cpp\nclass BankAccount {\nprivate:\n    double balance;\n    \npublic:\n    void deposit(double amount) {\n        if(amount > 0) balance += amount;\n    }\n    double getBalance() { return balance; }\n};\n\`\`\`\n\nWhat OOP concept are you implementing?`
    ];
    return oopResponses[Math.floor(Math.random() * oopResponses.length)];
  };
  
  const generateDatabaseResponse = (input: string): string => {
    const dbResponses = [
      `🗄️ **Database & SQL Help**\n\n**Basic SQL Queries**:\n\`\`\`sql\n-- Select data\nSELECT name, age FROM students WHERE age > 18;\n\n-- Insert data\nINSERT INTO students (name, age, grade) \nVALUES ('John', 20, 'A');\n\n-- Update data\nUPDATE students SET grade = 'B' WHERE id = 1;\n\n-- Delete data\nDELETE FROM students WHERE age < 16;\n\`\`\`\n\n**Joins**:\n• INNER JOIN: Matching records\n• LEFT JOIN: All from left table\n• RIGHT JOIN: All from right table\n\nWhat SQL operation do you need help with?`,
      
      `📈 **Advanced Database Concepts**\n\n**Normalization Example**:\n\`\`\`sql\n-- Before (1NF violation)\nStudents: [id, name, subjects]\n\n-- After (Normalized)\nStudents: [id, name]\nSubjects: [id, subject_name]\nEnrollments: [student_id, subject_id]\n\`\`\`\n\n**Indexes for Performance**:\n\`\`\`sql\nCREATE INDEX idx_student_name ON students(name);\n\`\`\`\n\n**ACID Properties**: Atomicity, Consistency, Isolation, Durability\n\nNeed help with database design or optimization?`,
      
      `🔗 **Database Relationships**\n\n**Join Example**:\n\`\`\`sql\nSELECT s.name, c.course_name, e.grade\nFROM students s\nINNER JOIN enrollments e ON s.id = e.student_id\nINNER JOIN courses c ON e.course_id = c.id\nWHERE e.grade > 'B';\n\`\`\`\n\n**Relationship Types**:\n• One-to-One (1:1)\n• One-to-Many (1:N)\n• Many-to-Many (M:N)\n\n**Foreign Keys**: Maintain referential integrity\n\nWhat database concept are you working on?`
    ];
    return dbResponses[Math.floor(Math.random() * dbResponses.length)];
  };
  
  const generateCSConceptResponse = (input: string): string => {
    const csResponses = [
      `🧠 **Computer Science Concepts**\n\n**Big O Notation**:\n• O(1): Constant time\n• O(log n): Logarithmic\n• O(n): Linear\n• O(n log n): Linearithmic\n• O(n²): Quadratic\n• O(2ⁿ): Exponential\n\n**Algorithm Analysis**:\n\`\`\`python\n# O(n) - Linear Search\ndef linear_search(arr, x):\n    for i in range(len(arr)):\n        if arr[i] == x:\n            return i\n    return -1\n\`\`\`\n\nWhich algorithm complexity are you analyzing?`,
      
      `🔄 **Recursion & Dynamic Programming**\n\n**Recursion Example**:\n\`\`\`python\ndef factorial(n):\n    if n <= 1:\n        return 1\n    return n * factorial(n-1)\n\`\`\`\n\n**DP Optimization**:\n\`\`\`python\ndef fibonacci_dp(n):\n    dp = [0, 1]\n    for i in range(2, n+1):\n        dp.append(dp[i-1] + dp[i-2])\n    return dp[n]\n\`\`\`\n\n**Key**: Break problems into subproblems, store solutions\n\nNeed help with recursive algorithms?`,
      
      `⚡ **Algorithm Strategies**\n\n**Divide & Conquer**:\n\`\`\`python\ndef merge_sort(arr):\n    if len(arr) <= 1:\n        return arr\n    \n    mid = len(arr) // 2\n    left = merge_sort(arr[:mid])\n    right = merge_sort(arr[mid:])\n    \n    return merge(left, right)\n\`\`\`\n\n**Greedy Approach**: Choose locally optimal\n**Backtracking**: Explore all possibilities\n**Dynamic Programming**: Optimal substructure\n\nWhich algorithmic approach interests you?`
    ];
    return csResponses[Math.floor(Math.random() * csResponses.length)];
  };
  
  const generatePhysicsResponse = (input: string): string => {
    const physicsResponses = [
      `⚛️ **Physics Concepts**\n\n**Newton's Laws**:\n1. F = ma (Force = mass × acceleration)\n2. Action-Reaction pairs\n3. Objects at rest stay at rest\n\n**Energy Conservation**:\nKE + PE = constant\nKE = ½mv²\nPE = mgh\n\n**Example Problem**:\nA 10kg ball falls from 20m height\nPE = 10 × 9.8 × 20 = 1960 J\n\nWhat physics concept do you need help with?`,
      
      `🌊 **Wave & Electromagnetic Physics**\n\n**Wave Equation**: v = fλ\n• v = velocity\n• f = frequency\n• λ = wavelength\n\n**Electromagnetic Spectrum**:\nRadio → Microwave → IR → Visible → UV → X-ray → Gamma\n\n**Light Properties**:\n• Speed: c = 3×10⁸ m/s\n• E = hf (Planck's equation)\n\nNeed help with wave mechanics or electromagnetism?`,
      
      `🔥 **Thermodynamics & Modern Physics**\n\n**Laws of Thermodynamics**:\n1. Energy conservation: ΔU = Q - W\n2. Entropy always increases\n3. Absolute zero unattainable\n\n**Quantum Concepts**:\n• Wave-particle duality\n• Uncertainty principle: Δx·Δp ≥ ℏ/2\n• Schrödinger equation\n\n**Relativity**: E = mc²\n\nWhich physics area interests you most?`
    ];
    return physicsResponses[Math.floor(Math.random() * physicsResponses.length)];
  };
  
  const generateChemistryResponse = (input: string): string => {
    const chemResponses = [
      `🧪 **Chemistry Help**\n\n**Periodic Trends**:\n• Atomic radius decreases across period\n• Ionization energy increases across period\n• Electronegativity increases across period\n\n**Chemical Bonding**:\n• Ionic: Metal + Non-metal\n• Covalent: Non-metal + Non-metal\n• Metallic: Metal + Metal\n\n**Balancing Equations**:\nC₂H₆ + O₂ → CO₂ + H₂O\n2C₂H₆ + 7O₂ → 4CO₂ + 6H₂O\n\nWhat chemistry topic do you need help with?`,
      
      `⚗️ **Organic Chemistry**\n\n**Functional Groups**:\n• Alkyl: -CH₃\n• Hydroxyl: -OH\n• Carboxyl: -COOH\n• Amino: -NH₂\n\n**Reactions Types**:\n• Substitution\n• Addition\n• Elimination\n• Rearrangement\n\n**IUPAC Naming**: Follow systematic rules for organic compounds\n\nNeed help with organic reactions or nomenclature?`,
      
      `🔬 **Chemical Calculations**\n\n**Molar Calculations**:\nMoles = mass / molar mass\nn = m / M\n\n**Gas Laws**:\n• Boyle's: PV = constant\n• Charles': V/T = constant\n• Ideal Gas: PV = nRT\n\n**Stoichiometry**:\nUse mole ratios from balanced equations\n\nWhat type of chemistry problem are you solving?`
    ];
    return chemResponses[Math.floor(Math.random() * chemResponses.length)];
  };
  
  const generateGeneralStudentResponse = (input: string): string => {
    const responses = [
      `🎓 **Academic Success Tips**\n\n**Effective Study Methods**:\n1️⃣ **Active Recall**: Test yourself frequently\n2️⃣ **Spaced Repetition**: Review at intervals\n3️⃣ **Feynman Technique**: Explain in simple terms\n4️⃣ **Practice Problems**: Apply concepts\n\n**Time Management**:\n• Pomodoro Technique (25min focus)\n• Prioritize difficult topics\n• Take regular breaks\n\nWhat subject area would you like to focus on?`,
      
      `💡 **Problem-Solving Strategy**\n\n**Universal Approach**:\n1. **Understand** the problem\n2. **Plan** your solution\n3. **Execute** step by step\n4. **Review** and verify\n\n**When Stuck**:\n• Break into smaller parts\n• Look for patterns\n• Try examples\n• Ask specific questions\n\n**Resources**: Practice regularly, seek help early, form study groups\n\nWhat specific challenge are you facing?`,
      
      `📚 **Learning Enhancement**\n\n**Memory Techniques**:\n• **Mnemonics**: Create memorable phrases\n• **Visual Maps**: Draw concept connections\n• **Analogies**: Relate to familiar concepts\n• **Chunking**: Group related information\n\n**Critical Thinking**:\n• Question assumptions\n• Analyze evidence\n• Consider alternatives\n• Draw logical conclusions\n\nHow can I help with your current studies?`
    ];
    return responses[Math.floor(Math.random() * responses.length)];
  };

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      // Check file size (max 5MB for demo)
      if (file.size > 5 * 1024 * 1024) {
        alert('File size must be less than 5MB');
        return;
      }
      
      setUploadedFile(file);
    }
    event.target.value = ''; // Reset input
  };

  const handleCreateAssessment = () => {
    if (suggestedAssessment && onCreateAssessment) {
      onCreateAssessment(suggestedAssessment);
      setShowAssessmentPreview(false);
      setSuggestedAssessment(null);
      
      // Add confirmation message
      const confirmationMessage: Message = {
        id: 'ai-confirm-' + Date.now(),
        type: 'ai',
        content: '✅ Assessment has been prepared for your review in the Assessment Manager. You can edit it before making it active for students.',
        timestamp: new Date()
      };
      setMessages(prev => [...prev, confirmationMessage]);
    }
  };

  if (!isEnabled) {
    return null;
  }

  return (
    <>
      {/* Mini AI Toggle Button */}
      <div className="fixed bottom-6 right-6 z-40">
        <button
          onClick={() => setIsOpen(!isOpen)}
          className={`w-16 h-16 rounded-full shadow-2xl transition-all duration-500 transform hover:scale-110 ${
            isOpen 
              ? 'bg-gradient-to-r from-red-500 to-pink-500 hover:from-red-600 hover:to-pink-600' 
              : 'bg-gradient-to-r from-blue-500 to-purple-600 hover:from-blue-600 hover:to-purple-700'
          } text-white flex items-center justify-center backdrop-blur-sm border border-white/20`}
        >
          {isOpen ? <X className="w-7 h-7" /> : <Bot className="w-7 h-7" />}
        </button>
        
        {!isOpen && messages.length > 1 && (
          <div className="absolute -top-2 -left-2 w-7 h-7 bg-gradient-to-r from-red-500 to-pink-500 rounded-full flex items-center justify-center pulse-3d">
            <span className="text-white text-xs font-bold">!</span>
          </div>
        )}
      </div>

      {/* Mini AI Chat Window */}
      {isOpen && (
        <div className="fixed bottom-28 right-6 w-96 h-96 bg-white rounded-xl shadow-2xl border border-gray-200 z-50 flex flex-col overflow-hidden">
          {/* Header */}
          <div className="bg-gradient-to-r from-blue-600 via-purple-600 to-pink-600 text-white p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center">
                <Bot className="w-5 h-5 mr-2" />
                <span className="font-semibold">
                  AI Assistant {userRole === 'staff' ? '(Staff)' : '(Student)'}
                </span>
              </div>
              <div className="flex items-center space-x-2">
                {userRole === 'staff' && (
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    className="p-2 hover:bg-white/20 rounded-lg transition-colors"
                    title="Upload file"
                  >
                    <Upload className="w-4 h-4" />
                  </button>
                )}
                <button
                  onClick={() => setIsOpen(false)}
                  className="p-2 hover:bg-white/20 rounded-lg transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-gradient-to-b from-gray-50 to-white">
            {messages.map((message) => (
              <div
                key={message.id}
                className={`flex ${message.type === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[80%] p-3 rounded-lg ${
                    message.type === 'user'
                      ? 'bg-gradient-to-r from-blue-500 to-purple-600 text-white shadow-lg'
                      : 'bg-white text-gray-800 shadow-md border border-gray-100'
                  }`}
                >
                  <div className="flex items-start space-x-2">
                    {message.type === 'ai' && <Bot className="w-4 h-4 mt-0.5 flex-shrink-0" />}
                    {message.type === 'user' && <User className="w-4 h-4 mt-0.5 flex-shrink-0" />}
                    <div className="flex-1">
                      <div className="whitespace-pre-wrap text-sm">{message.content}</div>
                      {message.fileAttachment && (
                        <div className="mt-2 p-2 bg-white/10 backdrop-blur-sm rounded-lg text-xs flex items-center">
                          <FileText className="w-3 h-3 mr-1" />
                          {message.fileAttachment.name}
                        </div>
                      )}
                      <div className="text-xs opacity-70 mt-1">
                        {message.timestamp.toLocaleTimeString()}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ))}
            
            {isLoading && (
              <div className="flex justify-start">
                <div className="bg-white text-gray-800 p-3 rounded-lg shadow-md border border-gray-100">
                  <div className="flex items-center space-x-2">
                    <Bot className="w-4 h-4" />
                    <div className="loading-3d w-6 h-6">
                    </div>
                  </div>
                </div>
              </div>
            )}
            
            <div ref={messagesEndRef} />
          </div>

          {/* File Upload Preview */}
          {uploadedFile && (
            <div className="px-4 py-3 border-t bg-gradient-to-r from-blue-50 to-purple-50">
              <div className="flex items-center justify-between text-sm">
                <div className="flex items-center text-gray-600">
                  <FileText className="w-4 h-4 mr-2" />
                  <span className="truncate">{uploadedFile.name}</span>
                </div>
                <button
                  onClick={() => setUploadedFile(null)}
                  className="text-red-500 hover:text-red-700 p-1 rounded hover:bg-red-50 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Input */}
          <div className="p-4 border-t bg-white">
            <div className="flex space-x-2">
              <input
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyPress={(e) => e.key === 'Enter' && handleSendMessage()}
                placeholder={userRole === 'staff' ? 'Ask questions or type "create an assessment"...' : 'Ask me anything about your studies...'}
                className="input-3d flex-1 text-sm"
                disabled={isLoading}
              />
              <button
                onClick={handleSendMessage}
                disabled={isLoading || (!inputText.trim() && !uploadedFile)}
                className="btn-3d btn-student p-3 disabled:bg-gray-400"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Hidden file input */}
          <input
            ref={fileInputRef}
            type="file"
            onChange={handleFileUpload}
            accept=".pdf,.txt,.doc,.docx,.md"
            className="hidden"
          />
        </div>
      )}

      {/* Assessment Preview Modal */}
      {showAssessmentPreview && suggestedAssessment && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="card-3d p-8 w-full max-w-2xl max-h-[80vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-xl font-bold text-gray-900">AI Generated Assessment</h3>
              <button
                onClick={() => setShowAssessmentPreview(false)}
                className="p-2 hover:bg-gray-100 rounded-full"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <h4 className="font-semibold text-gray-900">{suggestedAssessment.title}</h4>
                <p className="text-gray-600 text-sm">{suggestedAssessment.description}</p>
                <div className="mt-2 flex items-center space-x-4 text-sm text-gray-500">
                  <span>Duration: {suggestedAssessment.duration_minutes} minutes</span>
                  <span>Type: {suggestedAssessment.assessment_type}</span>
                  <span>Questions: {suggestedAssessment.questions.length}</span>
                </div>
              </div>

              <div className="border-t pt-4">
                <h5 className="font-medium text-gray-900 mb-3">Preview Questions:</h5>
                <div className="space-y-3">
                  {suggestedAssessment.questions.map((question, index) => (
                    <div key={index} className="bg-gray-50 p-3 rounded-lg">
                      <p className="font-medium text-sm mb-2">
                        Q{index + 1}: {question.question_text}
                      </p>
                      <div className="grid grid-cols-2 gap-1 text-xs">
                        <span className={question.correct_answer === 'A' ? 'text-green-600 font-medium' : ''}>
                          A) {question.option_a}
                        </span>
                        <span className={question.correct_answer === 'B' ? 'text-green-600 font-medium' : ''}>
                          B) {question.option_b}
                        </span>
                        <span className={question.correct_answer === 'C' ? 'text-green-600 font-medium' : ''}>
                          C) {question.option_c}
                        </span>
                        <span className={question.correct_answer === 'D' ? 'text-green-600 font-medium' : ''}>
                          D) {question.option_d}
                        </span>
                      </div>
                      <p className="text-xs text-gray-500 mt-1">
                        Points: {question.points} | Correct: {question.correct_answer}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="border-t pt-4 flex space-x-3">
                <button
                  onClick={handleCreateAssessment}
                  className="btn-3d btn-staff flex-1 py-3 px-6 flex items-center justify-center"
                >
                  <CheckCircle className="w-4 h-4 mr-2" />
                  Create This Assessment
                </button>
                <button
                  onClick={() => setShowAssessmentPreview(false)}
                  className="flex-1 border border-gray-300 text-gray-700 py-3 px-6 rounded-xl font-medium hover:bg-gray-50 transition-colors"
                >
                  Cancel
                </button>
              </div>
              <div className="text-xs text-gray-500 mt-2">
                <strong>AI Assistant Status:</strong> {isEnabled 
                  ? `Available for ${userRole}s` 
                  : userRole === 'student' 
                    ? 'Disabled during active assessments' 
                    : 'Currently unavailable'
                }
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}